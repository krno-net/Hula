// React ErrorBoundary that isolates user TSX render errors so hot-reload hosts stay alive and can report them.
import React, { Component, ReactComponent } from "@rbxts/react";

export interface ErrorBoundaryProps {
	onError?: (err: unknown) => void;
	children?: React.ReactNode;
}

interface ErrorBoundaryState {
	hasError: boolean;
}

class HulaErrorBoundaryImpl extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
	state: ErrorBoundaryState = { hasError: false };

	static getDerivedStateFromError(): ErrorBoundaryState {
		return { hasError: true };
	}

	componentDidCatch(err: unknown) {
		this.setState({ hasError: true });
		this.props.onError?.(err);
	}

	render() {
		if (this.state.hasError) return undefined;
		return this.props.children;
	}
}

// Wrap with @rbxts/react's ReactComponent adapter so react-lua sees __ctor and Component:extend().
export const HulaErrorBoundary = ReactComponent(HulaErrorBoundaryImpl) as unknown as typeof HulaErrorBoundaryImpl;
