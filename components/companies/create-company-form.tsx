"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/field";
import { createCompanyAction } from "@/lib/actions/companies";
import { companyFormSchema, slugFromName, type CompanyFormValues } from "@/lib/validations/company";

export function CreateCompanyForm({ addressSuffix }: { addressSuffix: string }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [slugEdited, setSlugEdited] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors },
  } = useForm<CompanyFormValues>({
    resolver: zodResolver(companyFormSchema) as Resolver<CompanyFormValues>,
    defaultValues: { name: "", slug: "", adminName: "", adminEmail: "" },
  });

  async function onSubmit(values: CompanyFormValues) {
    setSubmitting(true);
    const result = await createCompanyAction(values);
    setSubmitting(false);
    if (!result.success) {
      toast.error(result.message);
      for (const [field, message] of Object.entries(result.fieldErrors ?? {})) {
        setError(field as keyof CompanyFormValues, { message });
      }
      return;
    }
    toast.success(result.message);
    reset();
    setSlugEdited(false);
    router.refresh();
  }

  const nameField = register("name");
  const slugField = register("slug");

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">Create a company</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
          <Field label="Company name" error={errors.name?.message}>
            <Input
              {...nameField}
              onChange={(e) => {
                nameField.onChange(e);
                if (!slugEdited) setValue("slug", slugFromName(e.target.value));
              }}
            />
          </Field>
          <Field label={`Web address (…${addressSuffix})`} error={errors.slug?.message}>
            <Input
              {...slugField}
              onChange={(e) => {
                setSlugEdited(true);
                slugField.onChange(e);
              }}
            />
          </Field>
          <Field label="First admin's name" error={errors.adminName?.message}>
            <Input {...register("adminName")} />
          </Field>
          <Field label="First admin's email" error={errors.adminEmail?.message}>
            <Input type="email" {...register("adminEmail")} />
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating…" : "Create company and send invite"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
