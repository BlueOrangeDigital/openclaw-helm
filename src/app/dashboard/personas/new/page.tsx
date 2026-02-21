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
          className="text-sm text-blue-600 hover:underline"
        >
          &larr; Back to Personas
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-gray-900">
          Create Persona
        </h1>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-5">
        <PersonaForm />
      </div>
    </div>
  );
}
