import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import i18n from "@/lib/i18n";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled UI error:", error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-svh items-center justify-center p-6">
          <div className="bg-panel grid w-full max-w-sm gap-4 rounded-[2rem] p-7">
            <h1 className="text-lg font-semibold">{i18n.t("errors.server_error")}</h1>
            <Button onClick={() => window.location.reload()}>{i18n.t("common.tryAgain")}</Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
