import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
    try {
        const supabase = await createClient();
        const { data: { session } } = await supabase.auth.getSession();

        if (!session) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { type, category, date, amount, vendor, notes, uploadId } = body;

        // Validation
        if (!amount || !vendor || !date) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
        }

        // Get user's org_id
        const { data: profile } = await supabase
            .from('profiles')
            .select('org_id')
            .eq('id', session.user.id)
            .single();

        if (!profile?.org_id) {
            return NextResponse.json({ error: 'No organization found' }, { status: 404 });
        }

        // If uploadId is provided, fetch temp upload details
        let originalFilename = `Manual Entry - ${vendor}`;
        let storagePath = null;

        if (uploadId) {
            const { data: tempUpload } = await supabase
                .from('temp_uploads')
                .select('*')
                .eq('id', uploadId)
                .single();

            if (tempUpload) {
                originalFilename = tempUpload.file_name;
                storagePath = tempUpload.storage_path;
            }
        }

        // Insert into input_documents
        const { data, error } = await supabase
            .from('input_documents')
            .insert({
                org_id: profile.org_id,
                type: type,
                category: category,
                status: 'NORMALIZED',
                original_filename: originalFilename,
                storage_path: storagePath,
            })
            .select()
            .single();

        if (error) {
            console.error('Manual Entry DB Error:', error);
            // We continue though, or fail? 
            // If input_document fails, we probably shouldn't proceed. 
            throw error;
        }

        // Store actual financial record based on type
        // Normalize type to lowercase for comparison if needed, but assuming upper/Pascal from frontend
        // Expenses
        if (type === 'HDFC Bank Statement' || type === 'Kotak Bank Statement') {
            // Bank statements usually go via CSV mapping. 
            // If manual entry for bank statement? Unlikely single entry.
            // But if it is, maybe 'master_transactions'.
        } else if (type === 'INVOICE') {
            const { error: invoiceError } = await supabase
                .from('invoices')
                .insert({
                    org_id: profile.org_id,
                    invoice_number: 'MANUAL-' + Date.now(), // or generate
                    customer_name: vendor, // Vendor is usually who WE pay (if expense) or who pays US (if invoice).
                    // If uploading "Invoice", it implies Sales Invoice? Or Bill (payable)?
                    // "Extract invoice data: vendor...". Usually users upload BILLS they need to pay.
                    // But 'invoices' table usually tracks SALES invoices (Receivables).
                    // 'expenses' tracks Payables/Expenses.
                    // Let's assume 'INVOICE' type here means "Bill to pay" -> Expense?
                    // OR "Sales Invoice" -> Invoice.
                    // Given the fields (vendor, category), it smells like an Expense/Bill.
                    // But if the type is explicitly "INVOICE" selected by user...
                    // Let's look at `confirm-mapping`.
                    // In `confirm-mapping`, INVOICE maps to `invoices` table. EXPENSE maps to `expenses`.
                    // I will stick to that pattern.

                    issue_date: date,
                    total_amount: amount,
                    status: 'DRAFT'
                });
            if (invoiceError) console.error('Error creating invoice:', invoiceError);

        } else {
            // Default to Expense for 'EXPENSE', 'RECEIPT', or others
            const { error: expenseError } = await supabase
                .from('expenses')
                .insert({
                    org_id: profile.org_id,
                    user_id: session.user.id,
                    date: date,
                    amount: amount,
                    description: `${vendor} - ${category}`, // Merge for description
                    category: category,
                    status: 'PENDING',
                    // Link to the document
                    attachment_url: storagePath
                });
            if (expenseError) console.error('Error creating expense:', expenseError);
        }

        if (error) {
            console.error('Manual Entry DB Error:', error);
            return NextResponse.json({ error: 'Database error' }, { status: 500 });
        }

        return NextResponse.json({ success: true, document: data });

    } catch (error: any) {
        console.error('Manual Entry API Error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
