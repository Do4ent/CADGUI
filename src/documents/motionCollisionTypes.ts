import type {DriveMode} from './mechanism';

export type CollisionMode = 'off' | 'warn' | 'stop' | 'path';
export type MotionRange = {from: number; to: number; steps: number};
export type MotionRequest = MotionRange & {id: string; mode: DriveMode; close: boolean; adaptive?: boolean};
export type MotionHit = {
  ids: readonly [string, string];
  names: readonly [string, string];
  value: number;
  volume: number;
};
export type MotionStatus = {
  status: 'running' | 'clear' | 'hit' | 'error' | 'cancelled';
  checked: number;
  total: number;
  hit?: MotionHit;
  lastClear?: number;
  error?: string;
};
