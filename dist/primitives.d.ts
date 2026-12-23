import * as react_jsx_runtime from 'react/jsx-runtime';
import { ReactNode, ComponentPropsWithoutRef } from 'react';

type Tone = "neutral" | "sky" | "emerald" | "amber" | "rose" | "violet";
declare function Panel({ title, description, actions, children, className, }: {
    title?: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
}): react_jsx_runtime.JSX.Element;
declare function Badge({ children, tone, className, }: {
    children: ReactNode;
    tone?: Tone;
    className?: string;
}): react_jsx_runtime.JSX.Element;
declare function StatCard({ label, value, detail, tone, }: {
    label: ReactNode;
    value: ReactNode;
    detail?: ReactNode;
    tone?: Tone;
}): react_jsx_runtime.JSX.Element;
declare function EmptyState({ children }: {
    children?: ReactNode;
}): react_jsx_runtime.JSX.Element;
interface DataTableColumn<T> {
    key: string;
    header: ReactNode;
    cell: (row: T, index: number) => ReactNode;
    className?: string;
    headerClassName?: string;
}
declare function DataTable<T>({ rows, columns, getRowKey, empty, onRowClick, rowClassName, }: {
    rows: T[];
    columns: Array<DataTableColumn<T>>;
    getRowKey: (row: T, index: number) => string;
    empty?: ReactNode;
    onRowClick?: (row: T, index: number) => void;
    rowClassName?: (row: T, index: number) => string | false | null | undefined;
}): react_jsx_runtime.JSX.Element;
declare function ScoreMeter({ value }: {
    value?: number | null;
}): react_jsx_runtime.JSX.Element;
type ButtonProps = ComponentPropsWithoutRef<"button"> & {
    variant?: string;
};
/** The only native button of this package; it brings no styles of its own. */
declare function UnstyledButton({ type, ...props }: ComponentPropsWithoutRef<"button">): react_jsx_runtime.JSX.Element;
declare function Button({ className, variant: _variant, ...props }: ButtonProps): react_jsx_runtime.JSX.Element;
type CopyButtonProps = ButtonProps & {
    value: string;
    copyLabel?: string;
    copiedLabel?: string;
};
declare function CopyButton({ value, copyLabel, copiedLabel, className, onClick, ...props }: CopyButtonProps): react_jsx_runtime.JSX.Element;
declare function FieldGroup({ className, ...props }: ComponentPropsWithoutRef<"div">): react_jsx_runtime.JSX.Element;
declare function Field({ className, ...props }: ComponentPropsWithoutRef<"div">): react_jsx_runtime.JSX.Element;
declare function FieldContent({ className, ...props }: ComponentPropsWithoutRef<"div">): react_jsx_runtime.JSX.Element;
declare function FieldLabel({ className, ...props }: ComponentPropsWithoutRef<"label">): react_jsx_runtime.JSX.Element;
declare function FieldDescription({ className, ...props }: ComponentPropsWithoutRef<"p">): react_jsx_runtime.JSX.Element;
declare function Input({ className, ...props }: ComponentPropsWithoutRef<"input">): react_jsx_runtime.JSX.Element;
declare function Textarea({ className, ...props }: ComponentPropsWithoutRef<"textarea">): react_jsx_runtime.JSX.Element;

export { Badge, Button, CopyButton, DataTable, type DataTableColumn, EmptyState, Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, Input, Panel, ScoreMeter, StatCard, Textarea, type Tone, UnstyledButton };
