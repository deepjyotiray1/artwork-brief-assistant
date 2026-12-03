"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  PRODUCT_CATEGORIES,
  TARGET_MARKETS,
  type CreateProjectInput,
} from "@/lib/projects";
import { useProjects } from "@/lib/projects-store";

interface CreateProjectFormProps {
  onCancel: () => void;
  onSuccess?: (projectId: string) => void;
}

type FormErrors = Partial<Record<keyof CreateProjectInput, string>>;

export function CreateProjectForm({
  onCancel,
  onSuccess,
}: CreateProjectFormProps) {
  const router = useRouter();
  const { createProject } = useProjects();

  const [values, setValues] = useState<CreateProjectInput>({
    name: "",
    productName: "",
    sku: "",
    category: PRODUCT_CATEGORIES[0],
    targetMarket: TARGET_MARKETS[0],
    description: "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = (field: keyof CreateProjectInput, val: string) => {
    setValues((prev) => ({ ...prev, [field]: val }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const validate = (): FormErrors => {
    const nextErrors: FormErrors = {};
    if (!values.name.trim()) {
      nextErrors.name = "Project name is required.";
    } else if (values.name.trim().length < 3) {
      nextErrors.name = "Project name must be at least 3 characters.";
    }
    if (!values.productName.trim()) {
      nextErrors.productName = "Product name is required.";
    }
    if (!values.sku.trim()) {
      nextErrors.sku = "Product SKU is required.";
    } else if (!/^[A-Za-z0-9._-]{3,32}$/.test(values.sku.trim())) {
      nextErrors.sku =
        "Use 3–32 alphanumeric characters, dashes, dots, or underscores.";
    }
    if (!values.category.trim()) {
      nextErrors.category = "Select a product category.";
    }
    if (!values.targetMarket.trim()) {
      nextErrors.targetMarket = "Target market / country is required.";
    }
    if (!values.description.trim()) {
      nextErrors.description = "Short project description is required.";
    } else if (values.description.trim().length < 8) {
      nextErrors.description =
        "Provide a brief description (at least 8 characters).";
    }
    return nextErrors;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    const created = createProject(values);
    onSuccess?.(created.id);
    router.push(`/projects/${created.id}`);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor="project-name"
            className="block text-xs font-semibold text-slate-700"
          >
            Project Name <span className="text-rose-600">*</span>
          </label>
          <input
            id="project-name"
            type="text"
            value={values.name}
            onChange={(e) => updateField("name", e.target.value)}
            placeholder="e.g., Q3 Maple Reformulation & Weight Refresh"
            className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
              errors.name
                ? "border-rose-300 bg-rose-50/40 focus:border-rose-500"
                : "border-slate-200 bg-white focus:border-indigo-500"
            }`}
          />
          {errors.name && (
            <p className="mt-1 text-xs text-rose-600">{errors.name}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="product-name"
            className="block text-xs font-semibold text-slate-700"
          >
            Product Name <span className="text-rose-600">*</span>
          </label>
          <input
            id="product-name"
            type="text"
            value={values.productName}
            onChange={(e) => updateField("productName", e.target.value)}
            placeholder="e.g., Berry Crunch Granola"
            className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
              errors.productName
                ? "border-rose-300 bg-rose-50/40 focus:border-rose-500"
                : "border-slate-200 bg-white focus:border-indigo-500"
            }`}
          />
          {errors.productName && (
            <p className="mt-1 text-xs text-rose-600">{errors.productName}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="product-sku"
            className="block text-xs font-semibold text-slate-700"
          >
            Product SKU <span className="text-rose-600">*</span>
          </label>
          <input
            id="product-sku"
            type="text"
            value={values.sku}
            onChange={(e) => updateField("sku", e.target.value)}
            placeholder="e.g., SC-BCG-350"
            className={`mt-1.5 w-full rounded-lg border px-3 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none ${
              errors.sku
                ? "border-rose-300 bg-rose-50/40 focus:border-rose-500"
                : "border-slate-200 bg-white focus:border-indigo-500"
            }`}
          />
          {errors.sku && (
            <p className="mt-1 text-xs text-rose-600">{errors.sku}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="product-category"
            className="block text-xs font-semibold text-slate-700"
          >
            Product Category <span className="text-rose-600">*</span>
          </label>
          <select
            id="product-category"
            value={values.category}
            onChange={(e) => updateField("category", e.target.value)}
            className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none ${
              errors.category
                ? "border-rose-300 bg-rose-50/40 focus:border-rose-500"
                : "border-slate-200 bg-white focus:border-indigo-500"
            }`}
          >
            {PRODUCT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
          {errors.category && (
            <p className="mt-1 text-xs text-rose-600">{errors.category}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="target-market"
            className="block text-xs font-semibold text-slate-700"
          >
            Target Market / Country <span className="text-rose-600">*</span>
          </label>
          <select
            id="target-market"
            value={values.targetMarket}
            onChange={(e) => updateField("targetMarket", e.target.value)}
            className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none ${
              errors.targetMarket
                ? "border-rose-300 bg-rose-50/40 focus:border-rose-500"
                : "border-slate-200 bg-white focus:border-indigo-500"
            }`}
          >
            {TARGET_MARKETS.map((market) => (
              <option key={market} value={market}>
                {market}
              </option>
            ))}
          </select>
          {errors.targetMarket && (
            <p className="mt-1 text-xs text-rose-600">{errors.targetMarket}</p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="project-description"
            className="block text-xs font-semibold text-slate-700"
          >
            Short Project Description <span className="text-rose-600">*</span>
          </label>
          <textarea
            id="project-description"
            rows={3}
            value={values.description}
            onChange={(e) => updateField("description", e.target.value)}
            placeholder="Summarize the planned packaging change (e.g., pack downsize, allergen update, regulatory claim)..."
            className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
              errors.description
                ? "border-rose-300 bg-rose-50/40 focus:border-rose-500"
                : "border-slate-200 bg-white focus:border-indigo-500"
            }`}
          />
          {errors.description && (
            <p className="mt-1 text-xs text-rose-600">{errors.description}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="text-[11px] text-slate-500">
          Stored locally in browser storage for this demo session.
        </p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
          >
            {isSubmitting ? "Creating..." : "Create Project"}
          </button>
        </div>
      </div>
    </form>
  );
}
