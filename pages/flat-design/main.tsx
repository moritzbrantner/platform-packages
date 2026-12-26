import { Component, StrictMode, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { FlatSvgSceneEditor, type FlatDesignScene } from "@moritzbrantner/flat-design";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
} from "@moritzbrantner/ui";

import { demoScene } from "./demo-scene";
import "./styles.css";

const repositoryUrl = "https://github.com/moritzbrantner/platform-packages";
const packageUrl = `${repositoryUrl}/tree/main/packages/flat-design`;

function App() {
  const [scene, setScene] = useState<FlatDesignScene>(demoScene);

  return (
    <main className="mx-auto min-h-screen w-full max-w-[1600px] px-4 py-4 md:px-6">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight">Flat design editor</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Draw a small picture, make it move and save it as SVG. Try it: press Play, then pick
            Rectangle and drag on the picture. Your drawing stays in this tab, so export it before
            you leave.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10"
                disabled={scene === demoScene}
              >
                Reset demo
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Go back to the starting picture?</AlertDialogTitle>
                <AlertDialogDescription>
                  Your drawing is replaced. Undo brings it back as long as this tab stays open.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="min-h-10">Keep drawing</AlertDialogCancel>
                <AlertDialogAction className="min-h-10" onClick={() => setScene(demoScene)}>
                  Reset
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Button asChild variant="outline" size="sm" className="min-h-10">
            <a href={packageUrl}>View source</a>
          </Button>
        </div>
      </header>

      <section className="min-w-0" aria-label="Editor">
        <FlatSvgSceneEditor scene={scene} onSceneChange={setScene} />
      </section>

      <footer className="mt-10 max-w-3xl space-y-2 border-t border-border py-6 text-sm text-muted-foreground">
        <h2 className="font-semibold text-foreground">For developers</h2>
        <p>
          This page is the demo of <code>@moritzbrantner/flat-design</code>, a React package for
          drawing and animating flat SVG scenes. The editor above is its{" "}
          <code>FlatSvgSceneEditor</code> component, built from the source on the main branch, so
          the page also serves as the acceptance check for drawing, motion, import and export.
        </p>
        <p className="flex flex-wrap gap-x-4">
          <FooterLink href={`${packageUrl}#readme`}>How to use the package</FooterLink>
          <FooterLink href={repositoryUrl}>platform-packages on GitHub</FooterLink>
          <FooterLink href={`${repositoryUrl}/issues`}>Report a problem</FooterLink>
        </p>
      </footer>
    </main>
  );
}

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex min-h-10 items-center text-foreground underline underline-offset-4"
    >
      {children}
    </a>
  );
}

class CrashScreen extends Component<{ children: ReactNode }, { message?: string }> {
  override state: { message?: string } = {};

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override render() {
    if (this.state.message === undefined) {
      return this.props.children;
    }
    return (
      <main role="alert" className="mx-auto max-w-xl space-y-4 p-6">
        <h1 className="text-2xl font-semibold">The editor stopped working</h1>
        <p>
          Reload the page to start again with the demo picture. If it happens again, please report
          it with the message below.
        </p>
        <pre className="overflow-x-auto rounded-md bg-muted p-3 text-sm">{this.state.message}</pre>
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="min-h-10" onClick={() => window.location.reload()}>
            Reload
          </Button>
          <Button asChild variant="outline" className="min-h-10">
            <a href={`${repositoryUrl}/issues`}>Report a problem</a>
          </Button>
        </div>
      </main>
    );
  }
}

const root = document.getElementById("root");

if (!root) {
  throw new Error("Could not find #root.");
}

createRoot(root).render(
  <StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </StrictMode>,
);
