"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import api from "@/lib/api";
import { CheckCircle, XCircle, Loader2 } from "lucide-react";

type Status = "loading" | "success" | "failed";

function PaymentCallbackFallback() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl border border-gray-200 p-10 max-w-md w-full text-center">
        <Loader2 size={48} className="animate-spin text-brand mx-auto mb-4" />
        <h1 className="text-xl font-semibold text-gray-800">
          Verifying payment...
        </h1>
        <p className="text-gray-400 text-sm mt-2">Please wait a moment</p>
      </div>
    </div>
  );
}

function PaymentCallbackContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [bookId, setBookId] = useState("");

  useEffect(() => {
    const reference =
      searchParams.get("reference") || searchParams.get("trxref");
    if (!reference) {
      setStatus("failed");
      return;
    }

    let cancelled = false;
    const attempts = 10;

    const verify = async () => {
      for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
          const { data } = await api.post(`/purchases/verify/${reference}`);
          if (cancelled) return;
          setBookId(data.bookId);
          setStatus("success");
          setTimeout(() => router.push("/library"), 3000);
          return;
        } catch (err: any) {
          const status = err?.response?.status;
          // Don't retry a definitive rejection (e.g. payment genuinely failed).
          // Retry transient errors, and 409: Paystack is still processing the
          // payment, which is common with bank transfers.
          if (status && status < 500 && status !== 409) break;
          if (cancelled) return;
          if (attempt < attempts) await new Promise((r) => setTimeout(r, 3000));
        }
      }
      if (!cancelled) setStatus("failed");
    };

    verify();
    return () => {
      cancelled = true;
    };
  }, [searchParams, router]);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl border border-gray-200 p-10 max-w-md w-full text-center">
        {status === "loading" && (
          <>
            <Loader2
              size={48}
              className="animate-spin text-brand mx-auto mb-4"
            />
            <h1 className="text-xl font-semibold text-gray-800">
              Verifying payment...
            </h1>
            <p className="text-gray-400 text-sm mt-2">Please wait a moment</p>
          </>
        )}
        {status === "success" && (
          <>
            <CheckCircle size={56} className="text-brand mx-auto mb-4" />
            <h1 className="text-xl font-semibold text-gray-800">
              Payment successful!
            </h1>
            <p className="text-gray-500 text-sm mt-2 mb-6">
              Your book has been added to your library. Redirecting you now...
            </p>
            <Link
              href="/library"
              className="bg-brand text-white px-6 py-2.5 rounded-lg font-medium hover:bg-brand-dark transition-colors"
            >
              Go to library
            </Link>
          </>
        )}
        {status === "failed" && (
          <>
            <XCircle size={56} className="text-red-500 mx-auto mb-4" />
            <h1 className="text-xl font-semibold text-gray-800">
              Payment could not be verified
            </h1>
            <p className="text-gray-500 text-sm mt-2 mb-6">
              If money was deducted, open your library in a few minutes. Your book
              is added once Paystack confirms the payment. If it is still
              missing, please contact us.
            </p>
            <div className="flex gap-3 justify-center">
              <Link
                href="/store"
                className="bg-brand text-white px-5 py-2.5 rounded-lg font-medium hover:bg-brand-dark transition-colors"
              >
                Back to store
              </Link>
              <Link
                href="/library"
                className="border border-gray-200 text-gray-700 px-5 py-2.5 rounded-lg font-medium hover:bg-gray-50 transition-colors"
              >
                My library
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function PaymentCallbackPage() {
  return (
    <Suspense fallback={<PaymentCallbackFallback />}>
      <PaymentCallbackContent />
    </Suspense>
  );
}
