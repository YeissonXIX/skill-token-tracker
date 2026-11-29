'use client';

import { useMemo } from 'react';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Precision } from '@/core/domain/types';
import { formatShare, formatTokens } from '@/lib/format';
import {
  chartColors,
  tokenCategoryLabels,
  tokenCategoryOrder,
  type TokenCategory,
} from '@/theme/tokens';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { precisionLabels } from './metric-definitions';
import { tokenBarClasses, type TokenCategoryValues } from './TokenBreakdown';

interface RowBase {
  key: string;
  label: string;
  precision: Precision;
}

export interface StepBarStackedRow extends RowBase {
  values: TokenCategoryValues;
}

export interface StepBarSingleRow extends RowBase {
  value: number;
}

interface CommonProps {
  /** Called when a row is clicked (e.g. to expand its details). */
  onRowClick?: (key: string) => void;
}

export type StepBarChartProps = CommonProps &
  (
    | { mode?: 'stacked'; rows: readonly StepBarStackedRow[] }
    | { mode: 'single'; rows: readonly StepBarSingleRow[]; valueLabel: string }
  );

interface Datum extends RowBase {
  total: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  value: number;
}

const ROW_HEIGHT = 30;
const LABEL_WIDTH = 210;
const RIGHT_MARGIN = 120;
const MAX_LABEL_CHARS = 28;

const precisionMark: Record<Precision, string> = { exact: 'E', estimated: '~', unattributed: '?' };

function truncate(text: string): string {
  return text.length > MAX_LABEL_CHARS ? `${text.slice(0, MAX_LABEL_CHARS - 1)}…` : text;
}

/** Horizontal bars, one row per step occurrence. Height grows with the number of rows. */
export function StepBarChart(props: StepBarChartProps) {
  const single = props.mode === 'single';
  const { onRowClick } = props;

  const data: Datum[] = useMemo(() => {
    if (props.mode === 'single') {
      return props.rows.map((r) => ({
        key: r.key,
        label: r.label,
        precision: r.precision,
        total: r.value,
        value: r.value,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
      }));
    }
    return props.rows.map((r) => ({
      key: r.key,
      label: r.label,
      precision: r.precision,
      total: r.values.input + r.values.output + r.values.cacheRead + r.values.cacheWrite,
      value: 0,
      ...r.values,
    }));
  }, [props]);

  const grandTotal = data.reduce((sum, d) => sum + d.total, 0);
  const byKey = new Map(data.map((d) => [d.key, d]));
  const height = Math.max(data.length, 1) * ROW_HEIGHT + 16;

  const renderTick = (tick: { x?: number | string; y?: number | string; payload?: { value?: string } }) => {
    const datum = byKey.get(String(tick.payload?.value ?? ''));
    if (!datum) return <g />;
    const x = Number(tick.x ?? 0);
    const y = Number(tick.y ?? 0);
    const color = chartColors.precision[datum.precision];
    return (
      <g
        transform={`translate(${x},${y})`}
        style={onRowClick ? { cursor: 'pointer' } : undefined}
        onClick={onRowClick ? () => onRowClick(datum.key) : undefined}
      >
        <title>{`${datum.label} (${precisionLabels[datum.precision]})`}</title>
        <circle cx={-LABEL_WIDTH + 6} cy={0} r={6} fill="none" stroke={color} strokeWidth={1.5} />
        <text x={-LABEL_WIDTH + 6} y={0} dy={3} textAnchor="middle" fontSize={8} fill={color}>
          {precisionMark[datum.precision]}
        </text>
        <text x={-8} y={0} dy={4} textAnchor="end" fontSize={12} fill={chartColors.text}>
          {truncate(datum.label)}
        </text>
      </g>
    );
  };

  const renderTotal = (label: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; index?: number }) => {
    const datum = data[label.index ?? -1];
    if (!datum) return <g />;
    const x = Number(label.x ?? 0) + Number(label.width ?? 0) + 6;
    const y = Number(label.y ?? 0) + Number(label.height ?? 0) / 2;
    return (
      <text x={x} y={y} dy={4} fontSize={11} fill={chartColors.text}>
        {formatTokens(datum.total, true)} · {formatShare(datum.total, grandTotal)}
      </text>
    );
  };

  return (
    <Box className="gap-2 rounded-lg border border-border bg-surface p-3">
      <Box style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: RIGHT_MARGIN, bottom: 4, left: 0 }}
            barCategoryGap={6}
          >
            <XAxis type="number" hide domain={[0, 'dataMax']} />
            <YAxis
              type="category"
              dataKey="key"
              width={LABEL_WIDTH}
              tick={renderTick}
              axisLine={false}
              tickLine={false}
              interval={0}
            />
            <Tooltip
              cursor={{ fill: chartColors.cursor }}
              content={({ payload }) => {
                const datum = payload?.[0]?.payload as Datum | undefined;
                if (!datum) return null;
                return (
                  <div
                    style={{
                      background: chartColors.tooltipBackground,
                      border: `1px solid ${chartColors.tooltipBorder}`,
                      borderRadius: 6,
                      padding: '6px 8px',
                      fontSize: 12,
                      color: chartColors.text,
                    }}
                  >
                    <div style={{ marginBottom: 4 }}>{datum.label}</div>
                    {single
                      ? <div>{formatTokens(datum.value)} tokens</div>
                      : tokenCategoryOrder.map((k) => (
                          <div key={k}>
                            {tokenCategoryLabels[k]}: {formatTokens(datum[k])}
                          </div>
                        ))}
                    <div style={{ marginTop: 4 }}>
                      Total {formatTokens(datum.total)} ({formatShare(datum.total, grandTotal)})
                    </div>
                  </div>
                );
              }}
            />
            {single ? (
              <Bar
                dataKey="value"
                barSize={14}
                radius={[0, 3, 3, 0]}
                isAnimationActive={false}
                onClick={onRowClick ? (_d, index) => { const d = data[index]; if (d) onRowClick(d.key); } : undefined}
              >
                {data.map((d) => (
                  <Cell key={d.key} fill={chartColors.single} />
                ))}
                <LabelList content={renderTotal} />
              </Bar>
            ) : (
              tokenCategoryOrder.map((category: TokenCategory, i) => (
                <Bar
                  key={category}
                  dataKey={category}
                  stackId="tokens"
                  barSize={14}
                  fill={chartColors.tokens[category]}
                  isAnimationActive={false}
                  onClick={onRowClick ? (_d, index) => { const d = data[index]; if (d) onRowClick(d.key); } : undefined}
                >
                  {i === tokenCategoryOrder.length - 1 ? <LabelList content={renderTotal} /> : null}
                </Bar>
              ))
            )}
          </BarChart>
        </ResponsiveContainer>
      </Box>
      <HStack space="md" className="flex-wrap items-center">
        {single ? (
          <HStack space="xs" className="items-center">
            <Box className="h-2.5 w-2.5 rounded-sm bg-primary" />
            <Text className="text-xs text-content-secondary">
              {props.mode === 'single' ? props.valueLabel : ''}
            </Text>
          </HStack>
        ) : (
          tokenCategoryOrder.map((k) => (
            <HStack key={k} space="xs" className="items-center">
              <Box className={`h-2.5 w-2.5 rounded-sm ${tokenBarClasses[k]}`} />
              <Text className="text-xs text-content-secondary">{tokenCategoryLabels[k]}</Text>
            </HStack>
          ))
        )}
        <Text className="text-xs text-content-muted">
          Row marker: E exact, ~ estimated, ? unattributed
        </Text>
      </HStack>
    </Box>
  );
}
