import React, { useState, useEffect } from 'react';

interface ExtractedData {
    date?: string;
    amount?: number;
    vendor_name?: string;
    category?: string;
    invoice_number?: string;
    description?: string;
}

interface DocumentReviewPanelProps {
    file: { name: string; type?: string };
    previewUrl: string;
    extractedData: ExtractedData | null;
    onConfirm: (data: any) => void;
    onCancel: () => void;
    isSubmitting?: boolean;
}

export default function DocumentReviewPanel({
    file,
    previewUrl,
    extractedData,
    onConfirm,
    onCancel,
    isSubmitting = false
}: DocumentReviewPanelProps) {
    const [formData, setFormData] = useState({
        type: 'EXPENSE',
        date: '',
        amount: '',
        vendor: '',
        category: '',
        invoiceNumber: '',
        notes: ''
    });

    useEffect(() => {
        if (extractedData) {
            setFormData(prev => ({
                ...prev,
                date: extractedData.date || new Date().toISOString().split('T')[0],
                amount: extractedData.amount?.toString() || '',
                vendor: extractedData.vendor_name || '',
                category: extractedData.category || '',
                invoiceNumber: extractedData.invoice_number || '',
                notes: extractedData.description || ''
            }));
        } else {
            // Default date if nothing extracted
            setFormData(prev => ({
                ...prev,
                date: new Date().toISOString().split('T')[0]
            }));
        }
    }, [extractedData]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onConfirm({
            ...formData,
            amount: parseFloat(formData.amount) || 0
        });
    };

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    return (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 140px)', overflow: 'hidden' }}>
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <h2 style={{ margin: 0, fontSize: '1rem' }}>Review & Confirm</h2>
                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>• {file.name}</span>
                </div>
                <button onClick={onCancel} className="btn btn-sm btn-secondary">
                    Close
                </button>
            </div>

            <div className="card-body" style={{ flex: 1, display: 'flex', gap: '24px', padding: '0', overflow: 'hidden' }}>

                {/* Left Side: Document Preview */}
                <div style={{
                    flex: '1',
                    background: '#f9fafb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRight: '1px solid var(--gray-300)',
                    overflow: 'hidden',
                    position: 'relative'
                }}>
                    {isPdf ? (
                        <iframe
                            src={previewUrl}
                            style={{ width: '100%', height: '100%', border: 'none' }}
                            title="Document Preview"
                        />
                    ) : (
                        <img
                            src={previewUrl}
                            alt="Document Preview"
                            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                        />
                    )}
                </div>

                {/* Right Side: Form */}
                <div style={{ flex: '0 0 400px', display: 'flex', flexDirection: 'column', overflowY: 'auto', padding: '24px', background: 'var(--white)' }}>
                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', flex: 1 }}>
                        <div className="form-group">
                            <label className="form-label">Document Type</label>
                            <select
                                name="type"
                                value={formData.type}
                                onChange={handleChange}
                                className="form-select"
                            >
                                <option value="EXPENSE">Expense / Receipt</option>
                                <option value="INVOICE">Invoice (Bill)</option>
                                <option value="BANK_STATEMENT">Bank Statement</option>
                            </select>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                            <div className="form-group">
                                <label className="form-label">Date</label>
                                <input
                                    type="date"
                                    name="date"
                                    value={formData.date}
                                    onChange={handleChange}
                                    required
                                    className="form-input"
                                />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Amount</label>
                                <div style={{ position: 'relative' }}>
                                    <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--gray-500)', fontSize: '13px' }}>₹</span>
                                    <input
                                        type="number"
                                        name="amount"
                                        value={formData.amount}
                                        onChange={handleChange}
                                        placeholder="0.00"
                                        required
                                        step="0.01"
                                        className="form-input"
                                        style={{ paddingLeft: '24px', fontWeight: '600' }}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="form-group">
                            <label className="form-label">Vendor / Payer</label>
                            <input
                                type="text"
                                name="vendor"
                                value={formData.vendor}
                                onChange={handleChange}
                                placeholder="e.g. Amazon, Uber"
                                required
                                className="form-input"
                            />
                        </div>

                        <div className="form-group">
                            <label className="form-label">Category</label>
                            <select
                                name="category"
                                value={formData.category}
                                onChange={handleChange}
                                className="form-select"
                            >
                                <option value="">Select Category</option>
                                <option value="Office Supplies">Office Supplies</option>
                                <option value="Travel">Travel</option>
                                <option value="Software">Software</option>
                                <option value="Meals">Meals</option>
                                <option value="Professional Services">Professional Services</option>
                                <option value="Utilities">Utilities</option>
                                <option value="Rent">Rent</option>
                                <option value="Other">Other</option>
                            </select>
                        </div>

                        {formData.type === 'INVOICE' && (
                            <div className="form-group">
                                <label className="form-label">Invoice Number</label>
                                <input
                                    type="text"
                                    name="invoiceNumber"
                                    value={formData.invoiceNumber}
                                    onChange={handleChange}
                                    placeholder="INV-..."
                                    className="form-input"
                                />
                            </div>
                        )}

                        <div className="form-group">
                            <label className="form-label">Notes / Description</label>
                            <textarea
                                name="notes"
                                value={formData.notes}
                                onChange={handleChange}
                                rows={4}
                                className="form-input"
                                style={{ resize: 'none' }}
                            />
                        </div>

                        <div style={{ marginTop: 'auto', paddingTop: '24px', display: 'flex', gap: '12px', justifyContent: 'flex-end', borderTop: '1px solid var(--gray-200)' }}>
                            <button
                                type="button"
                                onClick={onCancel}
                                disabled={isSubmitting}
                                className="btn btn-secondary"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="btn btn-primary"
                            >
                                {isSubmitting ? 'Saving...' : 'Confirm & Save'}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
