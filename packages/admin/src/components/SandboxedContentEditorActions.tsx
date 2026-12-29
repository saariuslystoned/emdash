import { Button, DropdownMenu, useKumoToastManager } from "@cloudflare/kumo";
import type {
	ContentEditorActionResponse,
	ContentEditorActionInvocation,
} from "@emdash-cms/blocks";
import { useLingui } from "@lingui/react/macro";
import { DotsThree } from "@phosphor-icons/react";
import * as React from "react";

import { apiFetch } from "../lib/api/client.js";
import { useStableCallback } from "../lib/hooks.js";
import { resolvePluginLinkTarget } from "../lib/plugin-links.js";
import {
	editorExtensionUrl,
	type ResolvedSandboxedEditorAction,
} from "../lib/sandboxed-editor-extensions.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import type {
	BrowserEditorDraftRequest,
	EditorDraftResponse,
} from "./SandboxedContentEditorPanel.js";
import { declaredLabelTranslator } from "./Sidebar.js";

const MAX_TOOLBAR_ACTIONS = 3;

interface SelectionReview {
	excerpt: NonNullable<ContentEditorActionInvocation["selection"]>;
	isCurrent: () => boolean;
	actorId: string;
	baseRevision: string;
}

interface SandboxedContentEditorActionsProps {
	actions: ResolvedSandboxedEditorAction[];
	collection: string;
	entryId: string;
	locale?: string | null;
	isMobile?: boolean;
	disabled?: boolean;
	hasUnsavedChanges?: boolean;
	onEntryRefresh?: () => void | Promise<void>;
	captureSelection?: (
		selector: NonNullable<ResolvedSandboxedEditorAction["extension"]["selection"]>,
	) => SelectionReview | null;
	captureDraft?: (
		access: NonNullable<ResolvedSandboxedEditorAction["extension"]["draft"]>,
	) => BrowserEditorDraftRequest | null;
	onDraftResponse?: (
		access: NonNullable<ResolvedSandboxedEditorAction["extension"]["draft"]>,
		response: EditorDraftResponse,
	) => void;
}

export function SandboxedContentEditorActions({
	actions,
	collection,
	entryId,
	locale,
	isMobile = false,
	disabled = false,
	hasUnsavedChanges = false,
	onEntryRefresh,
	captureSelection,
	captureDraft,
	onDraftResponse,
}: SandboxedContentEditorActionsProps) {
	const { t, i18n } = useLingui();
	const toastManager = useKumoToastManager();
	const [pending, setPending] = React.useState<Set<string>>(() => new Set());
	const pendingRef = React.useRef(new Set<string>());
	const [confirming, setConfirming] = React.useState<ResolvedSandboxedEditorAction | null>(null);
	const [review, setReview] = React.useState<SelectionReview | null>(null);
	const [confirmError, setConfirmError] = React.useState<unknown>(null);
	const identity = `${collection}:${entryId}:${locale ?? ""}`;
	const identityRef = React.useRef(identity);
	identityRef.current = identity;
	const generations = React.useRef(new Map<string, number>());

	React.useEffect(() => {
		setReview(null);
		setPending(new Set());
		setConfirming(null);
		setConfirmError(null);
		pendingRef.current.clear();
		generations.current.clear();
	}, [identity]);

	const applyNavigation = React.useCallback(
		(action: ResolvedSandboxedEditorAction, response: ContentEditorActionResponse) => {
			if (!response.navigate) return;
			const href = resolvePluginLinkTarget(action.pluginId, response.navigate);
			if (!href) return;
			if (response.navigate.kind === "external") {
				const protocol = new URL(href).protocol;
				if (protocol === "http:" || protocol === "https:") {
					window.open(href, "_blank", "noopener,noreferrer");
					return;
				}
			}
			window.location.assign(href);
		},
		[],
	);

	const isActionDisabled = React.useCallback(
		(action: ResolvedSandboxedEditorAction) =>
			disabled || (hasUnsavedChanges && !action.extension.draft && !action.extension.selection),
		[disabled, hasUnsavedChanges],
	);

	const reviewCurrent = useStableCallback(
		(action: ResolvedSandboxedEditorAction, snapshot: SelectionReview) => {
			const selector = action.extension.selection;
			if (!selector || !snapshot.isCurrent() || !actions.includes(action)) return false;
			const current = captureSelection?.(selector);
			return (
				current?.baseRevision === snapshot.baseRevision && current.actorId === snapshot.actorId
			);
		},
	);

	const invoke = React.useCallback(
		async (action: ResolvedSandboxedEditorAction) => {
			if (isActionDisabled(action)) return;
			const key = `${action.pluginId}:${action.extension.id}`;
			if (pendingRef.current.has(key)) return;
			pendingRef.current.add(key);
			const requestIdentity = identity;
			const requestGeneration = (generations.current.get(key) ?? 0) + 1;
			generations.current.set(key, requestGeneration);
			setPending((current) => new Set(current).add(key));
			setConfirmError(null);
			try {
				let payload: Record<string, unknown> = {};
				if (action.extension.selection) {
					if (!review || !reviewCurrent(action, review))
						throw new Error(t`Select the passage again.`);
					payload = {
						selection: {
							...review.excerpt,
							actorId: review.actorId,
							baseRevision: review.baseRevision,
							collection,
							entryId,
							locale,
							pluginId: action.pluginId,
							extensionId: action.extension.id,
						},
					};
				} else if (action.extension.draft) {
					const draft = captureDraft?.(action.extension.draft);
					if (draft) payload = { draft };
				}
				const response = await apiFetch(
					editorExtensionUrl(
						collection,
						entryId,
						action.pluginId,
						"action",
						action.extension.id,
						locale,
					),
					{
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify(payload),
					},
				);
				if (
					requestIdentity !== identityRef.current ||
					generations.current.get(key) !== requestGeneration
				) {
					return;
				}
				if (!response.ok) throw new Error(t`Plugin action failed`);
				const body = (await response.json()) as {
					data: ContentEditorActionResponse & EditorDraftResponse;
				};
				if (
					requestIdentity !== identityRef.current ||
					generations.current.get(key) !== requestGeneration
				) {
					return;
				}
				if (action.extension.selection) {
					if (!review || !reviewCurrent(action, review))
						throw new Error(t`Select the passage again.`);
					if (body.data.toast)
						toastManager.add({ title: body.data.toast.message, variant: body.data.toast.type });
					setReview(null);
					setConfirming(null);
					return;
				}
				if (body.data.refresh) await onEntryRefresh?.();
				if (
					requestIdentity !== identityRef.current ||
					generations.current.get(key) !== requestGeneration
				) {
					return;
				}
				if (body.data.toast) {
					toastManager.add({ title: body.data.toast.message, variant: body.data.toast.type });
				}
				if (action.extension.draft && (body.data.patch || body.data.editorInvocation)) {
					onDraftResponse?.(action.extension.draft, body.data);
				}
				applyNavigation(action, body.data);
				setConfirming(null);
			} catch (error) {
				if (
					requestIdentity !== identityRef.current ||
					generations.current.get(key) !== requestGeneration
				) {
					return;
				}
				if (action.extension.confirm || action.extension.selection) setConfirmError(error);
				else toastManager.add({ title: t`Plugin action failed`, variant: "error" });
			} finally {
				if (requestIdentity === identityRef.current) {
					pendingRef.current.delete(key);
					setPending((current) => {
						const next = new Set(current);
						next.delete(key);
						return next;
					});
				}
			}
		},
		[
			applyNavigation,
			review,
			reviewCurrent,
			captureDraft,
			collection,
			isActionDisabled,
			entryId,
			identity,
			locale,
			onEntryRefresh,
			onDraftResponse,
			t,
			toastManager,
		],
	);

	const choose = React.useCallback(
		(action: ResolvedSandboxedEditorAction) => {
			if (isActionDisabled(action)) return;
			if (action.extension.selection) {
				const range = captureSelection?.(action.extension.selection);
				if (!range) {
					toastManager.add({
						title: t`Select saved text in one supported paragraph.`,
						variant: "error",
					});
					return;
				}
				setReview(range);
			}
			if (action.extension.confirm || action.extension.selection) {
				setConfirmError(null);
				setConfirming(action);
				return;
			}
			void invoke(action);
		},
		[captureSelection, isActionDisabled, invoke, t, toastManager],
	);

	const toolbarCandidates = isMobile
		? []
		: actions.filter((action) => action.extension.placement === "toolbar");
	const toolbarActions = toolbarCandidates.slice(0, MAX_TOOLBAR_ACTIONS);
	const overflowActions = actions.filter(
		(action) =>
			isMobile ||
			action.extension.placement === "overflow" ||
			(toolbarCandidates.includes(action) && !toolbarActions.includes(action)),
	);
	const translateLabel = declaredLabelTranslator(i18n, (id) => i18n._(id));
	const actionLabel = (action: ResolvedSandboxedEditorAction) =>
		translateLabel(action.extension.label);
	const confirmingKey = confirming ? `${confirming.pluginId}:${confirming.extension.id}` : null;
	const allActionsDisabled = actions.every(isActionDisabled);

	if (actions.length === 0) return null;
	return (
		<>
			{toolbarActions.map((action) => {
				const key = `${action.pluginId}:${action.extension.id}`;
				return (
					<Button
						key={key}
						type="button"
						size="sm"
						variant={action.extension.style === "danger" ? "destructive" : "secondary"}
						loading={pending.has(key)}
						disabled={isActionDisabled(action)}
						title={
							isActionDisabled(action) ? t`Save changes before running plugin actions` : undefined
						}
						onClick={() => choose(action)}
					>
						{actionLabel(action)}
					</Button>
				);
			})}
			{overflowActions.length > 0 ? (
				<DropdownMenu>
					<DropdownMenu.Trigger
						render={
							<Button
								type="button"
								variant="ghost"
								shape="square"
								aria-label={t`Plugin actions`}
								className="max-sm:w-full"
								disabled={allActionsDisabled}
								title={
									allActionsDisabled ? t`Save changes before running plugin actions` : undefined
								}
								icon={<DotsThree aria-hidden="true" />}
							/>
						}
					/>
					<DropdownMenu.Content align="end">
						{overflowActions.map((action) => {
							const key = `${action.pluginId}:${action.extension.id}`;
							return (
								<DropdownMenu.Item
									key={key}
									variant={action.extension.style === "danger" ? "danger" : "default"}
									disabled={isActionDisabled(action) || pending.has(key)}
									onClick={() => choose(action)}
								>
									{actionLabel(action)}
								</DropdownMenu.Item>
							);
						})}
					</DropdownMenu.Content>
				</DropdownMenu>
			) : null}
			{confirming?.extension.selection && review ? (
				<ConfirmDialog
					open
					onClose={() => {
						setReview(null);
						setConfirming(null);
						setConfirmError(null);
					}}
					title={actionLabel(confirming)}
					description={t`Send the selected text and its location to this plugin?`}
					confirmLabel={t`Send`}
					pendingLabel={t`Sending…`}
					variant="primary"
					confirmDisabled={disabled || !!confirmError}
					isPending={!!confirmingKey && pending.has(confirmingKey)}
					error={confirmError}
					onConfirm={() => void invoke(confirming)}
				>
					<div className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
						<span className="text-kumo-subtle">{t`Plugin`}</span>
						<bdi>{confirming.pluginId}</bdi>
						<span className="text-kumo-subtle">{t`Field`}</span>
						<bdi>
							{review.excerpt.field} ({locale})
						</bdi>
					</div>
					<q dir="auto" className="whitespace-pre-wrap wrap-anywhere">
						{review.excerpt.quote}
					</q>
				</ConfirmDialog>
			) : confirming?.extension.confirm ? (
				<ConfirmDialog
					open
					onClose={() => {
						if (!confirmingKey || !pending.has(confirmingKey)) {
							setConfirming(null);
							setConfirmError(null);
						}
					}}
					role={confirming.extension.style === "danger" ? "alertdialog" : "dialog"}
					title={confirming.extension.confirm.title}
					description={confirming.extension.confirm.text}
					confirmLabel={confirming.extension.confirm.confirm}
					cancelLabel={confirming.extension.confirm.deny}
					pendingLabel={t`Working…`}
					variant={confirming.extension.style === "danger" ? "destructive" : "primary"}
					confirmDisabled={isActionDisabled(confirming)}
					isPending={confirmingKey ? pending.has(confirmingKey) : false}
					error={confirmError}
					onConfirm={() => void invoke(confirming)}
				/>
			) : null}
		</>
	);
}
