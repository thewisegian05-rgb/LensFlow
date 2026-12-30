import { useEffect, useRef, useState } from "react";
import {
  FaQrcode,
  FaUpload,
  FaTrash,
  FaCheckCircle,
  FaExclamationCircle,
} from "react-icons/fa";
import { supabase } from "../../lib/supabaseClient";

// All client payments go to this ONE system account (run system_payments.sql first).
const TABLE = "system_payment_method";
const QR_BUCKET = "photographer-payment-qr";
const MAX_QR_SIZE = 5 * 1024 * 1024;
const PROVIDERS = ["GCash", "LANDBANK", "MariBank", "BDO", "BPI", "Maya", "Other"];

// SAMPLE terms: change to match your business.
const REFUND_RULES = [
  ["You cancel 14 days or more before the event", "Full refund of your downpayment."],
  ["You cancel 7 to 13 days before the event", "50% of your downpayment is refunded."],
  ["You cancel less than 7 days before, or do not show up", "The downpayment is not refunded."],
  ["We or the photographer cancel", "Full refund of everything you paid, or a new date if you prefer."],
  ["Wrong or double payment", "The extra amount is refunded in full."],
];

const INPUT =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white";
const LABEL = "mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300";

// Also exported so the client payment page can show the same policy.
export function RefundPolicy() {
  return (
    <div className="rounded-xl border border-slate-300 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Refund policy</h2>
      <dl className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
        {REFUND_RULES.map(([title, text]) => (
          <div key={title} className="py-3">
            <dt className="text-sm font-medium text-slate-800 dark:text-slate-200">{title}</dt>
            <dd className="mt-1 text-sm text-slate-500">{text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-slate-500">
        To ask for a refund, send a cancellation request from your booking.
        Approved refunds are sent within 7 working days.
      </p>
    </div>
  );
}

export default function PaymentSettings() {
  const fileRef = useRef(null);
  const [userId, setUserId] = useState(null);
  const [form, setForm] = useState({ provider: "GCash", name: "", number: "" });
  const [qrPath, setQrPath] = useState("");
  const [preview, setPreview] = useState("");
  const [file, setFile] = useState(null);
  const [removeQR, setRemoveQR] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { ok, text }

  const fail = (text) => setNotice({ ok: false, text });
  const update = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setNotice(null);
  };

  const signedUrl = async (path) => {
    const { data, error } = await supabase.storage.from(QR_BUCKET).createSignedUrl(path, 3600);
    if (error) throw error;
    return data.signedUrl;
  };

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth?.user) throw new Error("Please sign in again.");

        const { data, error } = await supabase.from(TABLE).select("*").eq("id", 1).maybeSingle();
        if (error) throw error;
        if (!active) return;

        setUserId(auth.user.id);
        if (data) {
          setForm({
            provider: data.provider,
            name: data.account_name,
            number: data.account_number,
          });
          setQrPath(data.qr_storage_path || "");
          if (data.qr_storage_path) {
            const url = await signedUrl(data.qr_storage_path);
            if (active) setPreview(url);
          }
        }
      } catch (error) {
        console.error("Payment settings load failed:", error);
        if (active) {
          setLoadFailed(true);
          fail(error.message || "Unable to load payment details.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const pickFile = (event) => {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(picked.type))
      return fail("Please select a PNG, JPG, or WEBP image.");
    if (picked.size > MAX_QR_SIZE) return fail("QR image must be 5 MB or smaller.");

    setFile(picked);
    setPreview(URL.createObjectURL(picked));
    setRemoveQR(false);
    setNotice(null);
  };

  const clearQR = () => {
    setFile(null);
    setPreview("");
    setRemoveQR(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!userId || loadFailed) return fail("Reload the page before saving.");

    const isGCash = form.provider === "GCash";
    const name = form.name.trim();
    const number = isGCash ? form.number.replace(/[\s-]+/g, "") : form.number.trim();

    if (!name) return fail("Enter the registered account holder name.");
    if (isGCash && !/^09\d{9}$/.test(number))
      return fail("Enter a valid 11-digit GCash mobile number.");
    if (!isGCash && !/^[A-Za-z0-9\s-]{5,30}$/.test(number))
      return fail("Enter a valid account number.");

    setSaving(true);
    setNotice(null);
    let uploaded = "";

    try {
      let finalPath = removeQR ? "" : qrPath;

      if (file) {
        const ext = file.name.split(".").pop().toLowerCase();
        const path = `${userId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage
          .from(QR_BUCKET)
          .upload(path, file, { contentType: file.type });
        if (error) throw error;
        uploaded = finalPath = path;
      }

      const { error } = await supabase.from(TABLE).upsert({
        id: 1,
        provider: form.provider,
        account_name: name,
        account_number: number,
        qr_storage_path: finalPath || null,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      uploaded = ""; // saved, so keep the new image

      if (qrPath && qrPath !== finalPath) {
        const { error: removeError } = await supabase.storage.from(QR_BUCKET).remove([qrPath]);
        if (removeError) console.warn("Old QR not removed:", removeError);
      }

      setQrPath(finalPath);
      setFile(null);
      setRemoveQR(false);
      setPreview(finalPath ? await signedUrl(finalPath) : "");
      setNotice({ ok: true, text: "System payment details have been saved." });
    } catch (error) {
      console.error("Saving payment details failed:", error);
      if (uploaded) await supabase.storage.from(QR_BUCKET).remove([uploaded]);
      fail(error.message || "Unable to save payment details.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="mt-6 animate-pulse text-sm text-slate-500">Loading payment details…</div>;
  }

  return (
    <section className="space-y-6">
      <form onSubmit={handleSave} className="space-y-5">
        <div>
          <label className={LABEL}>Bank / E-wallet</label>
          <select value={form.provider} onChange={(e) => update("provider", e.target.value)} className={INPUT}>
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p === "Other" ? "Other Bank / E-wallet" : p}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">All client payments will be sent to this system account.</p>
        </div>

        <div>
          <label className={LABEL}>Account Holder Name</label>
          <input
            value={form.name}
            onChange={(e) => update("name", e.target.value)}
            placeholder="Enter registered account name"
            maxLength={100}
            required
            className={INPUT}
          />
        </div>

        <div>
          <label className={LABEL}>
            {form.provider === "GCash" ? "GCash Mobile Number" : "Account Number / Mobile Number"}
          </label>
          <input
            value={form.number}
            onChange={(e) => update("number", e.target.value.replace(/[^A-Za-z0-9\s-]/g, ""))}
            placeholder={form.provider === "GCash" ? "09XX XXX XXXX" : "Enter your account number"}
            maxLength={30}
            required
            className={INPUT}
          />
        </div>

        <div>
          <label className={LABEL}>Payment QR Code (Optional, max 5 MB)</label>
          {preview ? (
            <div className="w-fit rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <img src={preview} alt="Payment QR code preview" className="h-48 w-48 object-contain" />
              <div className="mt-3 flex justify-between gap-3 text-sm">
                <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-2 text-sky-500">
                  <FaUpload /> Change
                </button>
                <button type="button" onClick={clearQR} className="flex items-center gap-2 text-rose-500">
                  <FaTrash /> Remove
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center rounded-xl border-2 border-dashed border-slate-300 px-5 py-9 text-sm font-semibold text-slate-600 hover:border-sky-500 dark:border-slate-700 dark:text-slate-300"
            >
              <FaQrcode className="mb-3 text-3xl text-slate-400" />
              Upload Payment QR Code
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pickFile} />
        </div>

        {notice && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-lg p-3 text-sm ${
              notice.ok ? "bg-emerald-500/10 text-emerald-600" : "bg-rose-500/10 text-rose-600"
            }`}
          >
            {notice.ok ? <FaCheckCircle className="mt-0.5" /> : <FaExclamationCircle className="mt-0.5" />}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="flex justify-end border-t border-slate-200 pt-5 dark:border-slate-700">
          <button
            type="submit"
            disabled={saving || loadFailed}
            className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Payment Details"}
          </button>
        </div>
      </form>

      <RefundPolicy />
    </section>
  );
} 