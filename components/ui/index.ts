// components/ui/index.ts
// Barrel export de todos os componentes do Design System
// Uso: import { Card, Button, Badge } from '../../components/ui';

export { Card } from './Card';
export type { CardProps, CardVariant } from './Card';
export { Button } from './Button';
export type { ButtonProps, ButtonSize, ButtonVariant } from './Button';
export { Badge } from './Badge';
export type { BadgeVariant, RiscoLevel, UserRole } from './Badge';
export { RISCO_LABELS } from './Badge';
export { EmptyState } from './EmptyState';
export { LoadingState } from './LoadingState';
export { ErrorState } from './ErrorState';
export { SectionHeader } from './SectionHeader';
export { Screen } from './Screen';
export type { ScreenProps } from './Screen';
export { AppHeader } from './AppHeader';
export type { AppHeaderProps } from './AppHeader';
export { FormField } from './FormField';
export type { FormFieldProps } from './FormField';
export { FlowProgress } from './FlowProgress';
export type { FlowProgressProps } from './FlowProgress';
export { ListRow } from './ListRow';
export type { ListRowProps } from './ListRow';
export { MetricCard } from './MetricCard';
export type { MetricCardProps } from './MetricCard';
export { ModuleCard } from './ModuleCard';
export type { ModuleCardProps } from './ModuleCard';
export { StateBanner } from './StateBanner';
export type { StateBannerProps, StateBannerVariant } from './StateBanner';
export { ConfirmSheet } from './ConfirmSheet';
export type { ConfirmSheetAction, ConfirmSheetProps } from './ConfirmSheet';
export { OptionSheet } from './OptionSheet';
export type { OptionSheetOption, OptionSheetProps } from './OptionSheet';
export { FormSheet } from './FormSheet';
export type { FormSheetProps } from './FormSheet';
export { ActionMenu } from './ActionMenu';
export type { ActionMenuItem, ActionMenuProps } from './ActionMenu';
export { ToastProvider, useToast } from './Toast';
export type { ToastOptions, ToastTone } from './Toast';
export { useReducedMotion } from './useReducedMotion';
export { useFieldTheme } from './useFieldTheme';

// Fase 2 do plano (docs/design-system/06-plano-implementacao.md) — padrão iOS aprovado em 13/12/2026
export { RiskBadge, RiskPill, RISK_LABELS } from './RiskBadge';
export type { RiskCode, RiskBadgeProps, RiskPillProps } from './RiskBadge';
export { IconTile } from './IconTile';
export type { IconTileProps } from './IconTile';
export { Segmented } from './Segmented';
export type { SegmentedOption, SegmentedProps } from './Segmented';
export { InsetGroup, InsetRow } from './InsetGroup';
export type { InsetGroupProps, InsetRowProps } from './InsetGroup';
export { LargeTitle } from './LargeTitle';
export type { LargeTitleProps } from './LargeTitle';
export { TabBar, TAB_BAR_MAX, TAB_BAR_HEIGHT, badgeText } from './TabBar';
export type { TabBarItem, TabBarProps } from './TabBar';
export { Switch } from './Switch';
export type { AppSwitchProps } from './Switch';
