import { useEffect, useMemo, useState } from "react";
import { Combobox, CurrencyInput, Modal, type ComboboxOption } from "../../components/ui";
import { propertiesApi, transactionsApi, uploadsApi, usersApi } from "../../lib/api";
import { formatNaira } from "../../lib/format";
import type { DealType, PaymentMethod, Property, UserSummary } from "../../types";

const DEAL_TYPES: ComboboxOption[] = [
  { value: "purchase", label: "Purchase (Marks Sold)" },
  { value: "rental", label: "Rental Lease (Marks Rented)" },
  { value: "shortlet", label: "Shortlet Booking (Marks Rented)" },
];

const PAYMENT_METHODS: ComboboxOption[] = [
  { value: "bank_transfer", label: "Bank Transfer (NIP / Wire)" },
  { value: "escrow", label: "Escrow Account" },
  { value: "cheque", label: "Certified Bank Cheque" },
  { value: "cash_receipt", label: "Verified Cash Receipt" },
];

interface RecordOfflineDealModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function RecordOfflineDealModal({ open, onClose, onCreated }: RecordOfflineDealModalProps) {
  const [properties, setProperties] = useState<Property[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);

  const [propertyId, setPropertyId] = useState("");
  const [buyerId, setBuyerId] = useState("");
  const [landlordId, setLandlordId] = useState("");
  const [agentId, setAgentId] = useState("");
  const [dealType, setDealType] = useState<DealType>("purchase");
  const [baseAmount, setBaseAmount] = useState<number>(0);
  const [agencyFee, setAgencyFee] = useState<number>(0);
  const [legalFee, setLegalFee] = useState<number>(0);
  const [cautionFee, setCautionFee] = useState<number>(0);
  const [serviceCharge, setServiceCharge] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank_transfer");
  const [paymentRef, setPaymentRef] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setPropertyId("");
    setBuyerId("");
    setLandlordId("");
    setAgentId("");
    setDealType("purchase");
    setBaseAmount(0);
    setAgencyFee(0);
    setLegalFee(0);
    setCautionFee(0);
    setServiceCharge(0);
    setPaymentMethod("bank_transfer");
    setPaymentRef("");
    setProofUrl("");
    setUploadingProof(false);
    setNotes("");
    setError("");
    Promise.all([propertiesApi.listAdminAll(), usersApi.directory()])
      .then(([props, dir]) => {
        setProperties(props.filter((p) => p.status === "published" || p.status === "reserved"));
        setUsers(dir);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load properties or users");
      });
  }, [open]);

  const propertyOptions = useMemo<ComboboxOption[]>(
    () =>
      properties.map((p) => ({
        value: p.id,
        label: p.title,
        subtitle: `${p.area || p.city}, ${p.state}`,
        badge: p.status,
      })),
    [properties],
  );

  const buyerOptions = useMemo<ComboboxOption[]>(
    () =>
      users
        .filter((u) => u.role === "customer")
        .map((u) => ({ value: u.id, label: u.name, subtitle: `${u.email} · ${u.phone}` })),
    [users],
  );

  const landlordOptions = useMemo<ComboboxOption[]>(
    () =>
      users
        .filter((u) => u.role === "landlord")
        .map((u) => ({ value: u.id, label: u.name, subtitle: u.agency_name || u.email })),
    [users],
  );

  const agentOptions = useMemo<ComboboxOption[]>(
    () =>
      users
        .filter((u) => u.role === "agent")
        .map((u) => ({ value: u.id, label: u.name, subtitle: u.agency_name || u.email })),
    [users],
  );

  function handleSelectProperty(id: string) {
    setPropertyId(id);
    const prop = properties.find((p) => p.id === id);
    if (prop) {
      setBaseAmount(prop.price_ngn);
      setAgencyFee(prop.agency_fee_ngn);
      setLegalFee(prop.legal_fee_ngn);
      setCautionFee(prop.caution_fee_ngn);
      setServiceCharge(prop.service_charge_ngn);
      setLandlordId(prop.landlord_id ?? "");
      setAgentId(prop.agent_id ?? "");
      setDealType(prop.listing_type === "rent" ? "rental" : prop.listing_type === "shortlet" ? "shortlet" : "purchase");
    }
  }

  async function handleProofUpload(file?: File) {
    if (!file) return;
    setError("");
    setUploadingProof(true);
    try {
      const uploaded = await uploadsApi.uploadFile(file);
      setProofUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload receipt");
    } finally {
      setUploadingProof(false);
    }
  }

  const totalOutlay = baseAmount + agencyFee + legalFee + cautionFee + serviceCharge;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!propertyId || !buyerId) {
      setError("Please select both a property and a buyer/tenant.");
      return;
    }
    if (baseAmount <= 0) {
      setError("Base amount must be greater than ₦0.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await transactionsApi.createDirect({
        property_id: propertyId,
        buyer_id: buyerId,
        landlord_id: landlordId || null,
        agent_id: agentId || null,
        transaction_type: dealType,
        base_amount_ngn: baseAmount,
        agency_fee_ngn: agencyFee,
        legal_fee_ngn: legalFee,
        caution_fee_ngn: cautionFee,
        service_charge_ngn: serviceCharge,
        payment_method: paymentMethod,
        payment_reference: paymentRef,
        proof_url: proofUrl || undefined,
        notes,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record transaction");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Direct Offline Sale / Rental"
      subtitle="Writes an immutable entry into the Admin Buyer & Tenant Ledger."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Combobox
            label="Property"
            options={propertyOptions}
            value={propertyId}
            onChange={handleSelectProperty}
            placeholder="Select property..."
            searchPlaceholder="Search properties..."
          />
          <Combobox
            label="Buyer / Tenant"
            options={buyerOptions}
            value={buyerId}
            onChange={setBuyerId}
            placeholder="Select customer..."
            searchPlaceholder="Search buyer name or email..."
          />
          <Combobox
            label="Landlord"
            options={landlordOptions}
            value={landlordId}
            onChange={setLandlordId}
            placeholder="Optional landlord..."
          />
          <Combobox
            label="Agent"
            options={agentOptions}
            value={agentId}
            onChange={setAgentId}
            placeholder="Optional agent..."
          />
          <Combobox
            label="Transaction Type"
            options={DEAL_TYPES}
            value={dealType}
            onChange={(v) => setDealType((v as DealType) || "purchase")}
            clearable={false}
          />
          <Combobox
            label="Payment Method"
            options={PAYMENT_METHODS}
            value={paymentMethod}
            onChange={(v) => setPaymentMethod((v as PaymentMethod) || "bank_transfer")}
            clearable={false}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="text-[11px] font-medium uppercase text-ink-muted">Base Amount (₦)</span>
            <CurrencyInput
              min={1}
              required
              allowEmpty
              value={baseAmount || ""}
              onChange={(v) => setBaseAmount(Number(v) || 0)}
              inputClassName="py-2 text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium uppercase text-ink-muted">Agency Fee (₦)</span>
            <CurrencyInput
              min={0}
              value={agencyFee}
              onChange={(v) => setAgencyFee(Number(v) || 0)}
              inputClassName="py-2 text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium uppercase text-ink-muted">Legal Fee (₦)</span>
            <CurrencyInput
              min={0}
              value={legalFee}
              onChange={(v) => setLegalFee(Number(v) || 0)}
              inputClassName="py-2 text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium uppercase text-ink-muted">Caution Fee (₦)</span>
            <CurrencyInput
              min={0}
              value={cautionFee}
              onChange={(v) => setCautionFee(Number(v) || 0)}
              inputClassName="py-2 text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium uppercase text-ink-muted">Service Charge (₦)</span>
            <CurrencyInput
              min={0}
              value={serviceCharge}
              onChange={(v) => setServiceCharge(Number(v) || 0)}
              inputClassName="py-2 text-sm"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium uppercase text-ink-muted">Bank / Receipt Ref</span>
            <input
              type="text"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="GTB-NIP-..."
              className="w-full rounded-xl border border-line bg-white px-3 py-2 font-mono text-sm"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-stone/60 px-3.5 py-2.5 text-xs">
          <span className="font-medium text-ink-muted">Total Initial Outlay Recorded</span>
          <span className="font-mono text-sm font-semibold tabular-nums text-ink">
            {formatNaira(totalOutlay)}
          </span>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium uppercase text-ink-muted">
            Payment Receipt Upload (Optional)
          </span>
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf"
            disabled={uploadingProof}
            onChange={(e) => void handleProofUpload(e.target.files?.[0])}
            className="w-full rounded-xl border border-line bg-stone px-3 py-2 text-xs text-ink"
          />
          {uploadingProof && <p className="text-xs text-ink-muted">Uploading receipt...</p>}
          {proofUrl && (
            <p className="text-xs text-emerald-700">Receipt uploaded and attached to ledger entry.</p>
          )}
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium uppercase text-ink-muted">Ledger Notes</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Handover summary, tenancy dates, or bank verification notes..."
            className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm"
          />
        </label>

        {error && <p className="text-xs text-danger">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line px-4 py-2 text-sm text-ink-muted hover:bg-stone"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || uploadingProof}
            className="rounded-xl bg-ink px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "Recording..." : "Save to Buyer Ledger"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
