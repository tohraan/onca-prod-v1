import { Extractor, ProcessingContext, ExtractionResult } from './definitions';

export class AiExtractor implements Extractor {
    canHandle(mimeType: string, filename: string): boolean {
        const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
        return allowed.includes(mimeType) || /\.(pdf|jpg|jpeg|png|webp)$/i.test(filename);
    }

    async extract(context: ProcessingContext): Promise<ExtractionResult> {
        // 1. Upload to Storage
        const fileExt = context.filename.split('.').pop();
        // Sanitize: simplified version of the one in route.ts
        const safeName = context.filename.replace(/[^a-zA-Z0-9.-]/g, '_');
        const storagePath = `${context.userId}/temp/${context.uploadId}-${safeName}`;

        const { error: uploadError } = await context.supabase
            .storage
            .from('documents')
            .upload(storagePath, context.buffer, {
                contentType: context.mimeType,
                upsert: true
            });

        if (uploadError) {
            throw new Error(`Storage error: ${uploadError.message}`);
        }

        // 2. Get Signed URL for AI
        const { data: signData } = await context.supabase
            .storage
            .from('documents')
            .createSignedUrl(storagePath, 60 * 5); // 5 minutes

        const signedUrl = signData?.signedUrl;
        let extractedData = null;

        if (signedUrl && process.env.OPENROUTER_API_KEY) {
            try {
                // Determine prompt based on hint, or use generic
                const extractionPrompt = `Extract EVERYTHING from this document. Return strict JSON.
                            
                Required Fields:
                - type: "INVOICE" | "RECEIPT" | "BANK_STATEMENT"
                - date (YYYY-MM-DD): Invoice or Date of Service
                - amount (number): Grand Total
                - tax_amount (number): Total VAT/GST/Tax
                - project_total (number): Subtotal before tax
                - vendor_name (string): Who sent this?
                - client_name (string): Who is this billed to?
                - category (string): Best guess expense category
                - invoice_number (string): ID of the document
                - gst_number (string): Tax ID of vendor
                - description (string): Brief summary
                - line_items (array): List of { description, quantity, amount }
                
                DYNAMIC FIELDS (Crucial):
                Extract ALL other labeled meaningful data (e.g. "Payment Terms", "Due Date", "PO Number", "Bank Name", "IBAN", "SWIFT", "Discount", "Shipping").
                Return as distinct key-value pairs in 'dynamic_fields'.
                
                JSON Format: 
                { 
                    "type": "INVOICE",
                    "date": "YYYY-MM-DD", 
                    "amount": 0.00, 
                    "tax_amount": 0.00,
                    "project_total": 0.00,
                    "vendor_name": "Name", 
                    "client_name": "Client Name",
                    "category": "Category", 
                    "invoice_number": "INV-123", 
                    "gst_number": "TRN...",
                    "description": "Desc",
                    "line_items": [],
                    "dynamic_fields": [
                        { "label": "Payment Terms", "value": "Net 30" }
                    ]
                }`;

                const aiResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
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
                    const jsonStr = content.replace(/```json\n?|```/g, '').trim();
                    extractedData = JSON.parse(jsonStr);
                }
            } catch (err) {
                console.error('AI Extraction failing silently:', err);
                // We don't fail the whole request, we just return null extraction
            }
        }

        return {
            extractedData,
            signedUrl,
            isManualRequired: true, // Always requires verification/manual entry for non-CSVs
            // columnSuggestions: undefined
        };
    }
}
