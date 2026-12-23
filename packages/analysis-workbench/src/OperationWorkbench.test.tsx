import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";

import { OperationWorkbench } from "./OperationWorkbench";
import { UnstyledButton } from "./primitives";
import type { SurfaceOperation } from "./types";

afterEach(cleanup);

const operation: SurfaceOperation = {
  id: "demo.run",
  name: "Run demo",
  inputSchema: {},
  outputSchema: {},
  exampleRequest: {},
  wasmSupported: true,
  serverSupported: true,
};

function Harness({ initial }: { initial: unknown }) {
  const [input, setInput] = useState(JSON.stringify(initial));
  return (
    <>
      <OperationWorkbench
        canRun
        error={null}
        input={input}
        operation={operation}
        operations={[operation]}
        running={false}
        selectedOperation={operation.id}
        onInputChange={setInput}
        onPreset={() => undefined}
        onRun={() => undefined}
        onSelectOperation={() => undefined}
      />
      <UnstyledButton type="button" onClick={() => setInput(JSON.stringify(initial))}>
        Reset from outside
      </UnstyledButton>
      <output data-testid="input">{input}</output>
    </>
  );
}

function submittedInput(): unknown {
  return JSON.parse(screen.getByTestId("input").textContent ?? "null");
}

function type(field: HTMLTextAreaElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

describe("structured input fields", () => {
  test("keep the field, its focus and the typed text during an edit", () => {
    render(<Harness initial={{ options: { limit: 1 } }} />);
    const field = screen.getByLabelText<HTMLTextAreaElement>("Options");
    field.focus();

    type(field, '{"limit":2}');

    expect(screen.getByLabelText("Options")).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('{"limit":2}');
    expect(submittedInput()).toEqual({ options: { limit: 2 } });
  });

  test("report invalid text without submitting it and follow outside changes", () => {
    render(<Harness initial={{ options: { limit: 1 } }} />);
    const field = screen.getByLabelText<HTMLTextAreaElement>("Options");

    type(field, '{"limit":2}');
    type(field, '{"limit":');
    expect(field.value).toBe('{"limit":');
    expect(submittedInput()).toEqual({ options: { limit: 2 } });

    fireEvent.click(screen.getByRole("button", { name: "Reset from outside" }));
    expect(JSON.parse(field.value)).toEqual({ limit: 1 });
  });
});

describe("list input fields", () => {
  test("accept a new line before its value is typed", () => {
    render(<Harness initial={{ labels: ["a"] }} />);
    const field = screen.getByLabelText<HTMLTextAreaElement>("Labels");

    type(field, "a\n");
    expect(field.value).toBe("a\n");
    expect(submittedInput()).toEqual({ labels: ["a"] });

    type(field, "a\nb");
    expect(submittedInput()).toEqual({ labels: ["a", "b"] });
  });

  test("stay numeric when emptied and do not submit unfinished numbers", () => {
    render(<Harness initial={{ sizes: [1, 2] }} />);
    const field = screen.getByLabelText<HTMLTextAreaElement>("Sizes");

    type(field, "");
    expect(submittedInput()).toEqual({ sizes: [] });
    type(field, "-");
    expect(field.value).toBe("-");
    expect(submittedInput()).toEqual({ sizes: [] });
    type(field, "-3");
    expect(submittedInput()).toEqual({ sizes: [-3] });
  });

  test("stay text when emptied", () => {
    render(<Harness initial={{ labels: ["a"] }} />);
    const field = screen.getByLabelText<HTMLTextAreaElement>("Labels");

    type(field, "");
    type(field, "b");
    expect(submittedInput()).toEqual({ labels: ["b"] });
  });
});
