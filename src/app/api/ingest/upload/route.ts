import { createClient } from '@/lib/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { generateColumnSuggestions } from '@core/normalization/column-mapping';

// Supabase storage object keys are S3-compatible and have restrictions on
// characters. We normalise the original filename into a safe slug while
// preserving the extension.
function sanitizeFileName(originalName: string): string {
    const trimmed = originalName.trim();
    const lastDot = trimmed.lastIndexOf('.');
    const base = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
    const ext = lastDot > 0 ? trimmed.slice(lastDot) : '';

    // Replace anything not alphanumeric, dot, dash, underscore with a dash.
    const safeBase = base.replace(/[^a-zA-Z0-9._-]/g, '-');

    // Collapse consecutive dashes and trim them from the ends.
    const normalisedBase = safeBase.replace(/-+/g, '-').replace(/^-+|-+$/g, '') || 'file';

    return `${normalisedBase}${ext}`;
}

export async function POST(request: NextRequest) {
    try {
        const supabase = await createClient();

        // Check authentication
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Get user's organization
        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', user.id)
            .single();

        if (!profile?.org_id) {
            return NextResponse.json(
                { error: 'Organization not found' },
                { status: 400 }
            );
        }

        const formData = await request.formData();
        const file = formData.get('file') as File;

        // `fileType` is a coarse hint used for CSV column suggestions.
        // It comes from the client and must stay within the allowed domain.
        const rawFileType = (formData.get('fileType') as string) || 'GENERAL';
        const allowedFileTypes = new Set(['BANK_STATEMENT', 'INVOICE', 'EXPENSE', 'GENERAL']);
        const fileType = allowedFileTypes.has(rawFileType) ? rawFileType : 'GENERAL';

        if (!file) {
            return NextResponse.json({ error: 'No file provided' }, { status: 400 });
        }

        const isCSV = file.name.toLowerCase().endsWith('.csv');
        let csvContent = '';
        let suggestions = null;

        if (isCSV) {
            // Read file content and generate suggestions
            csvContent = await file.text();
            suggestions = generateColumnSuggestions(
                csvContent,
                fileType as 'BANK_STATEMENT' | 'INVOICE' | 'EXPENSE' | 'GENERAL'
            );
        }

        // Store file metadata in database
        const uploadId = crypto.randomUUID();

        // If it's not a CSV, we should probably upload it to storage instead of database text
        let storagePath = '';
        if (!isCSV) {
            const buffer = Buffer.from(await file.arrayBuffer());
            const safeName = sanitizeFileName(file.name);
            const filename = `${user.id}/temp/${uploadId}-${safeName}`;

            const { data: uploadData, error: uploadError } = await supabase
                .storage
                .from('documents')
                .upload(filename, buffer, {
                    contentType: file.type,
                });

            if (uploadError) {
                console.error('Storage error details:', {
                    code: (uploadError as any).statusCode,
                    message: (uploadError as any).message,
                    error: uploadError
                });

                // Check for specific error types
                const errorMessage = (uploadError as any).message || 'Failed to upload file';

                // If it's an RLS/policy error, provide helpful guidance
                if (errorMessage.includes('row-level security') ||
                    errorMessage.includes('policy') ||
                    errorMessage.includes('Bucket not found')) {
                    return NextResponse.json({
                        error: `Storage configuration issue: ${errorMessage}. Please ensure the 'documents' bucket exists and has proper RLS policies.`
                    }, { status: 500 });
                }

                return NextResponse.json({ error: errorMessage }, { status: 500 });
            }
            storagePath = filename;
        }

        const { error: dbError } = await supabase.from('temp_uploads').insert({
            id: uploadId,
            org_id: profile.org_id,
            user_id: user.id,
            file_name: file.name,
            file_type: fileType,
            file_content: isCSV ? csvContent : null,
            storage_path: !isCSV ? storagePath : null,
            is_manual_required: !isCSV,
            expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
        });

        if (dbError) {
            console.error('Error storing upload:', {
                code: dbError.code,
                message: dbError.message,
                details: dbError.details,
                hint: dbError.hint,
                error: dbError
            });

            // Provide more specific error for RLS issues
            const errorMsg = dbError.message || 'Unknown database error';
            if (errorMsg.includes('row-level security') || dbError.code === '42501') {
                return NextResponse.json(
                    { error: `RLS policy error: ${errorMsg}. Please run the temp_uploads migration.` },
                    { status: 500 }
                );
            }

            return NextResponse.json(
                { error: `Database error: ${errorMsg}` },
                { status: 500 }
            );
        }

        // AI Extraction for PDF/Images
        let extractedData = null;
        let signedUrl = null;

        if (!isCSV && storagePath) {
            try {
                // Get a signed URL for AI access
                const { data: urlData, error: urlError } = await supabase
                    .storage
                    .from('documents')
                    .createSignedUrl(`${user.id}/temp/${uploadId}-${sanitizeFileName(file.name)}`, 60 * 5); // 5 mins

                // Note: The storagePath was constructed as `${user.id}/temp/${uploadId}-${safeName}`
                // But sanitizeFileName is a local function. 
                // Let's reuse the logic used to create filename:
                // const filename = `${user.id}/temp/${uploadId}-${safeName}`;
                // We should use the EXACT path we uploaded to.
                // In the code above: filename variable holds the full path.
                // But 'filename' variable scope is inside the if(!isCSV) block. 
                // We stored it in 'storagePath'.

                if (storagePath) {
                    const { data: signData, error: signError } = await supabase
                        .storage
                        .from('documents')
                        .createSignedUrl(storagePath, 60 * 5);

                    if (signData?.signedUrl) {
                        signedUrl = signData.signedUrl;

                        const openRouterKey = process.env.OPENROUTER_API_KEY;
                        if (openRouterKey) {
                            const extractionPrompt = `Extract invoice details. Return specific JSON.
                            Fields: date (YYYY-MM-DD), amount (number), vendor_name (string), category (string), invoice_number (string), description (string).
                            JSON Format: { "date": "YYYY-MM-DD", "amount": 0, "vendor_name": "Name", "category": "Category", "invoice_number": "INV", "description": "Desc" }`;

                            const aiResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                                method: 'POST',
                                headers: {
                                    'Authorization': `Bearer ${openRouterKey}`,
                                    'Content-Type': 'application/json',
                                },
                                body: JSON.stringify({
                                    model: process.env.LLM_MODEL || 'openai/gpt-4o',
                                    messages: [
                                        {
                                            role: 'user',
                                            content: [
                                                { type: 'text', text: extractionPrompt },
                                                { type: 'image_url', image_url: { url: signedUrl } }
                                            ]
                                        }
                                    ],
                                    temperature: 0.1
                                })
                            });

                            const aiResult = await aiResponse.json();
                            const content = aiResult.choices?.[0]?.message?.content;
                            if (content) {
                                try {
                                    const jsonStr = content.replace(/```json\n?|```/g, '').trim();
                                    extractedData = JSON.parse(jsonStr);
                                } catch (e) {
                                    console.error('Failed to parse AI JSON', e);
                                }
                            }
                        }
                    }
                }
            } catch (err) {
                console.error('AI Extraction step failed', err);
            }
        }

        // Return details
        return NextResponse.json({
            uploadId,
            fileName: file.name,
            fileType,
            isManualRequired: !isCSV,
            columnSuggestions: suggestions?.suggestions || [],
            requiredColumns: suggestions?.requiredColumns || [],
            optionalColumns: suggestions?.optionalColumns || [],
            extractedData,
            signedUrl
        });
    } catch (error) {
        console.error('Upload error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
