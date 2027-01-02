import { useId, type ComponentProps, type ReactNode } from "react";
import { FormProvider, useController, type FieldValues, type UseFormReturn } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Picker, type PickerKind } from "@/components/Picker";
import { TagInput } from "@/components/TagInput";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/hooks/useData";
import { ApiError, type Query } from "@/lib/api";
import type { Option } from "@/lib/types";
import { cn } from "@/lib/utils";

/** A form whose `onSubmit` may throw: the error is shown in the form, next to its field when we know which. */
export function Form<T extends FieldValues>({
  form,
  onSubmit,
  children,
  className,
}: {
  form: UseFormReturn<T>;
  onSubmit: (values: T) => Promise<unknown>;
  children: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation();
  const error = form.formState.errors.root?.message;
  const submit = form.handleSubmit(async (values) => {
    try {
      await onSubmit(values);
    } catch (e) {
      const field = e instanceof ApiError && e.code === "invalid_input" ? String(e.details.field) : "";
      if (field in form.getValues()) form.setError(field as never, { message: t("form.invalid") }, { shouldFocus: true });
      else form.setError("root", { message: errorText(e) });
    }
  });
  return (
    <FormProvider {...form}>
      <form
        noValidate
        className={cn("grid gap-4", className)}
        onSubmit={(event) => {
          // React passes events from a dialog to the form it was opened from.
          event.stopPropagation();
          void submit(event);
        }}
      >
        {children}
        {error && (
          <p role="alert" className="text-alert-text text-sm">
            {error}
          </p>
        )}
      </form>
    </FormProvider>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Button type="submit" disabled={busy}>
      {children ?? t("common.save")}
    </Button>
  );
}

export interface FieldProps {
  name: string;
  label: string;
  hint?: ReactNode;
  required?: boolean;
  /** Returns what is wrong with the value, if anything. */
  check?: (value: string) => string | undefined;
  className?: string;
}

function useField({ name, hint, required, check }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const { field, fieldState } = useController({ name, rules: {
    required: required && t("form.required"),
    validate: check && ((value) => check(value) ?? true),
  } });
  const error = fieldState.error?.message;
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return {
    id,
    field,
    error,
    aria: { id, "aria-invalid": !!error || undefined, "aria-describedby": describedBy, "aria-required": required },
  };
}

function Field({
  id,
  label,
  hint,
  error,
  required,
  className,
  children,
}: Omit<FieldProps, "name"> & { id: string; error?: string; children: ReactNode }) {
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required && (
          <span aria-hidden className="text-muted-foreground -ml-1">
            *
          </span>
        )}
      </Label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-alert-text text-xs">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField(
  props: FieldProps & {
    multiline?: boolean;
    suggestions?: string[];
  } & Pick<
    ComponentProps<"input">,
    "type" | "autoComplete" | "inputMode" | "placeholder" | "autoFocus" | "maxLength" | "min" | "max"
  >,
) {
  const { name: _name, label, hint, required, check: _check, className, multiline, suggestions, ...input } = props;
  const { id, field, error, aria } = useField(props);
  return (
    <Field {...{ id, label, hint, required, className, error }}>
      {multiline ? (
        <Textarea {...field} {...aria} placeholder={input.placeholder} autoFocus={input.autoFocus} rows={3} />
      ) : (
        <Input {...field} {...aria} {...input} list={suggestions && `${id}-list`} />
      )}
      {suggestions && (
        <datalist id={`${id}-list`}>
          {suggestions.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      )}
    </Field>
  );
}

export function NewPasswordField({ name, label }: { name: string; label: string }) {
  const { t } = useTranslation();
  return (
    <TextField
      name={name}
      label={label}
      type="password"
      autoComplete="new-password"
      required
      hint={t("auth.passwordHint")}
      check={(value) => {
        // The server hashes the first 72 bytes only, so a longer password is refused.
        const length = new TextEncoder().encode(value).length;
        return value.length < 12 ? t("auth.passwordTooShort") : length > 72 ? t("auth.passwordTooLong") : undefined;
      }}
    />
  );
}

export interface Choice {
  value: string;
  label: string;
}

/** A select with a list of options. `emptyLabel` adds a first choice that stands for "". */
export function Choose({
  value,
  onChange,
  options,
  emptyLabel,
  className,
  ...trigger
}: {
  value: string;
  onChange: (value: string) => void;
  options: Choice[];
  emptyLabel?: string;
  className?: string;
  disabled?: boolean;
} & Pick<ComponentProps<"button">, "id" | "aria-label" | "aria-invalid" | "aria-describedby" | "aria-required">) {
  return (
    <Select value={value || null} onValueChange={(next: string | null) => onChange(next ?? "")}>
      <SelectTrigger {...trigger} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {emptyLabel !== undefined && <SelectItem value={null}>{emptyLabel}</SelectItem>}
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SelectField(props: FieldProps & { options: Choice[]; emptyLabel?: string; disabled?: boolean }) {
  const { label, hint, required, className, options, emptyLabel, disabled } = props;
  const { id, field, error, aria } = useField(props);
  return (
    <Field {...{ id, label, hint, required, className, error }}>
      <Choose {...aria} {...{ options, emptyLabel, disabled }} value={field.value} onChange={field.onChange} />
    </Field>
  );
}

export function CheckField(props: FieldProps) {
  const { label, hint, className } = props;
  const { id, field } = useField(props);
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <Checkbox
        id={id}
        checked={field.value}
        onCheckedChange={field.onChange}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5"
      />
      <div className="grid gap-1">
        <Label htmlFor={id} className="leading-5">
          {label}
        </Label>
        {hint && (
          <p id={`${id}-hint`} className="text-muted-foreground text-xs">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

/** Its value is an `Option` or null. */
export function PickerField(
  props: FieldProps & {
    kind: PickerKind;
    query?: Query;
    creatable?: boolean;
    onPick?: (option: Option | null) => void;
  },
) {
  const { label, hint, required, className, kind, query, creatable, onPick } = props;
  const { id, field, error, aria } = useField(props);
  return (
    <Field {...{ id, label, hint, required, className, error }}>
      <Picker
        {...aria}
        {...{ kind, query, creatable }}
        value={field.value}
        onChange={(option) => {
          field.onChange(option);
          onPick?.(option);
        }}
      />
    </Field>
  );
}

export function TagsField(props: FieldProps) {
  const { label, hint, className } = props;
  const { id, field } = useField(props);
  return (
    <Field {...{ id, label, hint, className }}>
      <TagInput id={id} value={field.value} onChange={field.onChange} />
    </Field>
  );
}
