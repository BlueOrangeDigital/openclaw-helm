import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { PersonaForm } from "@/components/persona-form";

export default async function NewPersonaPage() {
  await requireAuth();

  return (
    <div>
      <div className="mb-6">
        <Link
          href="/dashboard/personas"
          className="text-sm hover:underline"
          style={{ color: "#FF6B2C" }}
        >
          &larr; Back to Personas
        </Link>
        <h1
          className="mt-2 text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
        >
          Create Persona
        </h1>
      </div>

      <div
        className="rounded-lg bg-white p-5"
        style={{ border: "1px solid rgba(15,29,47,0.08)" }}
      >
        <PersonaForm />
      </div>
    </div>
  );
}
