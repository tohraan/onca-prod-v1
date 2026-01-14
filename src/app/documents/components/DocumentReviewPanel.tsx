import React, { useState, useEffect } from 'react';

interface ExtractedData {
    type?: string;
    date?: string;
    amount?: number;
    tax_amount?: number;
    project_total?: number;
    vendor_name?: string;
    client_name?: string;
    category?: string;
    invoice_number?: string;
    gst_number?: string;
    description?: string;
    line_items?: any[];
    dynamic_fields?: { label: string; value: string | number; type?: string }[];
}

interface DocumentReviewPanelProps {
    file: { name: string; type?: string };
    previewUrl: string;
    extractedData: ExtractedData | null;
    onConfirm?: (data: any) => void;
    onCancel: () => void;
    isSubmitting?: boolean;
    isLoading?: boolean;
}

export default function DocumentReviewPanel({
    file,
    previewUrl,
    extractedData,
    onConfirm,
    onCancel,
    isSubmitting = false,
    isLoading = false
}: DocumentReviewPanelProps) {
    const [formData, setFormData] = useState({
        type: 'EXPENSE',
        date: '',
        amount: '',
        taxAmount: '',
        vendor: '',
        client: '',
        category: '',
        invoiceNumber: '',
        gstNumber: '',
        notes: ''
    });

    const [dynamicFields, setDynamicFields] = useState<{ label: string; value: string; isAi: boolean }[]>([]);

    // Status tracking
    const [fieldStatus, setFieldStatus] = useState<Record<string, 'pending' | 'verified'>>({});
    const [fieldIsAi, setFieldIsAi] = useState<Record<string, boolean>>({});

    useEffect(() => {
        if (extractedData) {
            const data = {
                type: extractedData.type === 'INVOICE' ? 'INVOICE' : 'EXPENSE',
                date: extractedData.date || new Date().toISOString().split('T')[0],
                amount: extractedData.amount?.toString() || '',
                taxAmount: extractedData.tax_amount?.toString() || '',
                vendor: extractedData.vendor_name || '',
                client: extractedData.client_name || '',
                category: extractedData.category || '',
                invoiceNumber: extractedData.invoice_number || '',
                gstNumber: extractedData.gst_number || '',
                notes: extractedData.description || ''
            };
            setFormData(prev => ({ ...prev, ...data }));

            // Mark AI fields
            const aiFields: Record<string, boolean> = {};
            if (extractedData.amount) aiFields.amount = true;
            if (extractedData.vendor_name) aiFields.vendor = true;
            if (extractedData.client_name) aiFields.client = true;
            if (extractedData.tax_amount) aiFields.taxAmount = true;
            if (extractedData.invoice_number) aiFields.invoiceNumber = true;
            if (extractedData.gst_number) aiFields.gstNumber = true;
            if (extractedData.date) aiFields.date = true;
            setFieldIsAi(aiFields);

            if (extractedData.dynamic_fields) {
                setDynamicFields(extractedData.dynamic_fields.map(f => ({
                    label: f.label,
                    value: f.value.toString(),
                    isAi: true
                })));
            }
        } else if (!isLoading) {
            setFormData(prev => ({
                ...prev,
                date: new Date().toISOString().split('T')[0]
            }));
        }
    }, [extractedData, isLoading]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleDynamicChange = (index: number, key: 'label' | 'value', val: string) => {
        const newFields = [...dynamicFields];
        newFields[index] = { ...newFields[index], [key]: val };
        setDynamicFields(newFields);
    };

    const removeDynamicField = (index: number) => {
        setDynamicFields(prev => prev.filter((_, i) => i !== index));
    };

    const addDynamicField = () => {
        setDynamicFields(prev => [...prev, { label: '', value: '', isAi: false }]);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (onConfirm) {
            onConfirm({
                ...formData,
                amount: parseFloat(formData.amount) || 0,
                taxAmount: parseFloat(formData.taxAmount) || 0,
                dynamicFields: dynamicFields.map(f => ({ label: f.label, value: f.value }))
            });
        }
    };

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    // --- Adaptive Configuration ---
    interface FormFieldConfig {
        key: string;
        label: string;
        value: any;
        type: 'text' | 'number' | 'date' | 'select';
        placeholder?: string;
        required?: boolean;
        section: 'main' | 'details' | 'meta';
        isSystem?: boolean;
    }

    const getFieldsConfig = (): FormFieldConfig[] => {
        const fields: FormFieldConfig[] = [];

        // 1. Core Fields
        fields.push({ key: 'date', label: 'Date', value: formData.date, type: 'date', required: true, section: 'main' });
        fields.push({ key: 'amount', label: 'Total Amount', value: formData.amount, type: 'number', required: true, placeholder: '0.00', section: 'main' });

        // 2. Context Fields
        if (formData.type === 'INVOICE') {
            fields.push({ key: 'client', label: 'Billed To (Client)', value: formData.client, type: 'text', placeholder: 'Client Name', section: 'main' });
        } else {
            fields.push({ key: 'vendor', label: 'Vendor / Merchant', value: formData.vendor, type: 'text', required: true, placeholder: 'Merchant Name', section: 'main' });
        }

        fields.push({ key: 'category', label: 'Category', value: formData.category, type: 'select', section: 'main' });

        // 3. Details (Adaptive: only if relevant or usually present)
        fields.push({ key: 'invoiceNumber', label: 'Invoice / Ref #', value: formData.invoiceNumber, type: 'text', placeholder: 'INV-...', section: 'details' });
        fields.push({ key: 'taxAmount', label: 'Tax Amount', value: formData.taxAmount, type: 'number', placeholder: '0.00', section: 'details' });

        if (formData.gstNumber || formData.type === 'INVOICE') {
            fields.push({ key: 'gstNumber', label: 'Tax ID / GST', value: formData.gstNumber, type: 'text', placeholder: 'TRN...', section: 'details' });
        }

        return fields;
    };

    const activeFields = getFieldsConfig();

    // Render Helpers
    const renderFieldInput = (f: FormFieldConfig) => {
        const isAi = fieldIsAi[f.key];
        const status = fieldStatus[f.key];

        // Custom Render for Select
        if (f.type === 'select') {
            return (
                <div key={f.key} className="form-group" style={{ marginBottom: '16px' }}>
                    <label className="form-label">{f.label}</label>
                    <select name={f.key} value={f.value} onChange={handleChange} className="form-select" style={{ width: '100%' }}>
                        <option value="">Select Category</option>
                        {['Office Supplies', 'Travel', 'Software', 'Meals', 'Professional Services', 'Utilities', 'Rent', 'Other'].map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                        ))}
                    </select>
                </div>
            );
        }

        // Standard Verifiable Field Logic inline
        return (
            <div key={f.key} className="form-group" style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <label className="form-label" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {f.label}
                        {isAi && <span style={{ fontSize: '10px', color: '#7c3aed', background: '#ede9fe', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>✨ AI</span>}
                    </label>
                    {status === 'verified' && <span style={{ fontSize: '10px', color: 'var(--success)', fontWeight: 600 }}>✓ VERIFIED</span>}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                        type={f.type}
                        name={f.key}
                        value={f.value}
                        onChange={(e) => {
                            setFieldIsAi(prev => ({ ...prev, [f.key]: false }));
                            setFieldStatus(prev => ({ ...prev, [f.key]: 'verified' }));
                            handleChange(e as any);
                        }}
                        placeholder={f.placeholder}
                        className="form-input"
                        style={{
                            flex: 1,
                            borderColor: status === 'verified' ? 'var(--success)' : (isAi ? '#8b5cf6' : 'var(--gray-300)'),
                            backgroundColor: status === 'verified' ? '#f0fdf4' : (isAi ? '#f5f3ff' : 'var(--white)')
                        }}
                    />
                    {/* Actions */}
                    <button type="button" onClick={() => setFieldStatus(prev => ({ ...prev, [f.key]: 'verified' }))}
                        style={{ width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--gray-300)', borderRadius: '6px', background: 'white', color: 'var(--success)', cursor: 'pointer' }}>✓</button>
                    <button type="button" onClick={() => {
                        handleChange({ target: { name: f.key, value: '' } } as any);
                        setFieldStatus(prev => ({ ...prev, [f.key]: 'pending' }));
                    }} style={{ width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--gray-300)', borderRadius: '6px', background: 'white', color: 'var(--gray-400)', cursor: 'pointer' }}>✕</button>
                </div>
            </div>
        );
    };

    return (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 140px)', overflow: 'hidden' }}>
            <style jsx>{`
                @keyframes pulse { 0% { opacity: 0.6; } 50% { opacity: 0.8; } 100% { opacity: 0.6; } }
            `}</style>

            {/* Header */}
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--gray-200)', padding: '16px 24px' }}>
                <div>
                    <h2 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>Review Extraction</h2>
                    <div style={{ fontSize: '12px', color: 'var(--gray-500)' }}>{file.name}</div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={onCancel} className="btn btn-secondary btn-sm">Close</button>
                    {!isLoading && <button onClick={handleSubmit} className="btn btn-primary btn-sm">{isSubmitting ? 'Saving...' : 'Confirm'}</button>}
                </div>
            </div>

            <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
                {/* Preview */}
                <div style={{ flex: 1, background: '#f8fafc', padding: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRight: '1px solid var(--gray-200)' }}>
                    {isPdf ? (
                        <iframe src={previewUrl} style={{ width: '100%', height: '100%', border: 'none', borderRadius: '4px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }} />
                    ) : (
                        <img src={previewUrl} style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: '4px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }} />
                    )}
                </div>

                {/* Adaptive Panel */}
                <div style={{ width: '400px', overflowY: 'auto', background: 'white', padding: '24px' }}>
                    {isLoading ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingTop: '40px', alignItems: 'center' }}>
                            <div className="spinner" style={{ width: '32px', height: '32px', borderRadius: '50%', border: '3px solid var(--primary-100)', borderTopColor: 'var(--primary)', animation: 'spin 1s linear infinite' }} />
                            <p style={{ color: 'var(--gray-500)', fontSize: '14px' }}>Analyzing document structure...</p>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit}>
                            {/* Document Type Selector */}
                            <div style={{ padding: '12px', background: 'var(--primary-50)', borderRadius: '8px', border: '1px solid var(--primary-100)', marginBottom: '24px' }}>
                                <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--primary-700)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Document Type</label>
                                <select
                                    name="type"
                                    value={formData.type}
                                    onChange={handleChange as any}
                                    style={{ width: '100%', marginTop: '4px', padding: '6px', borderRadius: '4px', border: '1px solid var(--primary-200)', background: 'white', fontWeight: 500, outline: 'none' }}
                                >
                                    <option value="EXPENSE">Expense / Receipt</option>
                                    <option value="INVOICE">Invoice (Bill)</option>
                                    <option value="BANK_STATEMENT">Bank Statement</option>
                                </select>
                            </div>

                            {/* Render Active Fields */}
                            <div>
                                <h3 style={{ fontSize: '13px', fontWeight: 600, color: 'var(--gray-800)', borderBottom: '1px solid var(--gray-100)', paddingBottom: '8px', marginBottom: '16px' }}>Extracted Details</h3>
                                {activeFields.map(f => renderFieldInput(f))}
                            </div>

                            {/* Dynamic Fields Section */}
                            {(dynamicFields.length > 0) && (
                                <div style={{ marginTop: '32px' }}>
                                    <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#7c3aed', display: 'flex', alignItems: 'center', gap: '6px', borderBottom: '1px solid #ede9fe', paddingBottom: '8px', marginBottom: '16px' }}>
                                        ✨ Smart Fields
                                    </h3>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                        {dynamicFields.map((field, i) => (
                                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px', borderRadius: '6px', background: 'var(--gray-50)' }}>
                                                <input
                                                    value={field.label}
                                                    onChange={(e) => handleDynamicChange(i, 'label', e.target.value)}
                                                    placeholder="Label"
                                                    style={{ width: '100px', fontSize: '12px', fontWeight: 600, color: 'var(--gray-700)', background: 'transparent', border: 'none', borderRight: '1px solid var(--gray-200)', paddingRight: '8px' }}
                                                />
                                                <input
                                                    value={field.value}
                                                    onChange={(e) => handleDynamicChange(i, 'value', e.target.value)}
                                                    className="no-focus-outline"
                                                    style={{ flex: 1, fontSize: '13px', background: 'transparent', border: 'none', paddingLeft: '4px' }}
                                                    placeholder="Value"
                                                />
                                                <button type="button" onClick={() => removeDynamicField(i)} style={{ color: 'var(--gray-400)', cursor: 'pointer', background: 'none', border: 'none', fontSize: '16px', padding: '0 8px' }}>×</button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div style={{ marginTop: '16px' }}>
                                <button type="button" onClick={addDynamicField} style={{ fontSize: '12px', color: 'var(--primary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>+ Add Custom Field</button>
                            </div>

                            {/* Notes */}
                            <div style={{ marginTop: '24px', borderTop: '1px solid var(--gray-100)', paddingTop: '16px' }}>
                                <label className="form-label">Notes</label>
                                <textarea name="notes" value={formData.notes} onChange={handleChange} rows={2} className="form-input" style={{ width: '100%', resize: 'none' }} placeholder="Optional remarks..." />
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}
