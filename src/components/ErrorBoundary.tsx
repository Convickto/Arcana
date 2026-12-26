import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: ''
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro inesperado ao renderizar a aplicação.'
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ARCANA ErrorBoundary:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#0B0E14] text-[#F3EFE6] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#D4A359]/35 bg-[#111622] p-6 text-center space-y-4">
            <h1 className="font-display text-xl font-bold text-[#F6F0E4]">
              Algo deu errado
            </h1>
            <p className="text-sm text-[#B8B0A0]">
              Não foi possível concluir a operação agora. Tente recarregar a página para continuar jogando.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] w-full rounded-xl bg-[#D4A359] px-5 text-sm font-semibold text-[#0B0E14] hover:bg-[#E4B870]"
            >
              Recarregar ARCANA
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
