import type { ReactNode } from 'react';
import type { DressId, OrnamentId, ShopId } from '../engine/types';

/** Small pictures of the things people wear or plant, drawn with the theme's palette. */
const M = 'var(--maroon)', T = 'var(--terracotta)', W = 'var(--wood)', L = 'var(--green)', B = 'var(--brass)', S = 'var(--sand)', D = 'var(--silver)', K = 'var(--lily)', P = 'var(--petal)';
const flower = (x: number, y: number, r: number, c: string) => <g key={`${x} ${y}`}>{[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={x + Math.sin((a * Math.PI) / 180) * r} cy={y - Math.cos((a * Math.PI) / 180) * r} r={r * 0.78} fill={c} />)}<circle cx={x} cy={y} r={r * 0.5} fill={B} /></g>;
const ring = (n: number, f: (a: number, i: number) => ReactNode) => Array.from({ length: n }, (_, i) => f((i / (n - 1)) * Math.PI, i));

const PICTURES: Record<DressId | OrnamentId | 'flowers' | 'croton' | 'hibiscus' | 'oleander' | 'waterLily' | 'reeds', ReactNode> = {
  jubba: <><path d="M18 7l-9 5-5 15 6 2 3-8v20h22V21l3 8 6-2-5-15-9-5c-2 3-10 3-12 0Z" fill={T} /><path d="M18 7c2 3 10 3 12 0l-1 4h-10ZM22 11h4v12h-4Z" fill={M} /><path d="M24 14v.1M24 18v.1M24 22v.1" stroke={B} strokeWidth="2" strokeLinecap="round" /></>,
  silkSkirt: <><path d="M17 8h14l9 32H8Z" fill={L} /><path d="M20 12l-5 22M24 12v22M28 12l5 22" stroke={W} strokeWidth="1.2" opacity=".6" /><path d="M9.700 34h28.600l1.700 6H8Z" fill={B} /><path d="M16.500 7h15v4h-15Z" fill={B} /></>,
  silkVeshti: <><path d="M14 7h20l3 33H11Z" fill={S} stroke={W} strokeWidth="1" /><path d="M11.500 34h25l.5 6H11Z" fill={B} /><path d="M25 7h5l2 33h-6Z" fill={B} opacity=".75" /><path d="M13.800 7h20.400l.3 3h-21Z" fill={B} /></>,
  silkSaree: <><path d="M17 20h14l6 21H11Z" fill={M} /><path d="M12 37h24l1 4H11Z" fill={B} /><path d="M17 8h14v12H17Z" fill={L} /><path d="M30 6l5 4 3 24-7 2-1-16-13 5v-6l11-7Z" fill={M} stroke={B} strokeWidth="1.500" strokeLinejoin="round" /><path d="M31.200 29.500l6.500-1 .5 5.500-6.800 2Z" fill={B} /><path d="M18 27v.1M23 31v.1M27 26v.1M17 33v.1M28 34v.1" stroke={B} strokeWidth="2" strokeLinecap="round" /></>,
  kaappu: <><ellipse cx="24" cy="24" rx="14" ry="13" fill="none" stroke={W} strokeWidth="8" /><ellipse cx="24" cy="24" rx="14" ry="13" fill="none" stroke={D} strokeWidth="6" /><circle cx="19" cy="37" r="4.500" fill={D} stroke={W} /><circle cx="29" cy="37" r="4.500" fill={D} stroke={W} /></>,
  nethiChutti: <><path d="M24 5v21" stroke={B} strokeWidth="3" strokeDasharray=".1 4" strokeLinecap="round" /><circle cx="24" cy="31" r="7.500" fill={B} /><circle cx="24" cy="31" r="3.500" fill={M} /><circle cx="24" cy="41.500" r="2.500" fill={B} /></>,
  goldChain: <><path d="M9 8c0 17 9 24 15 27C30 32 39 25 39 8" fill="none" stroke={B} strokeWidth="2.500" /><circle cx="24" cy="38" r="5" fill={B} /><circle cx="24" cy="38" r="2" fill={M} /></>,
  templeNecklace: <>{ring(13, (a, i) => <circle key={i} cx={24 + Math.cos(a) * 16} cy={10 + Math.sin(a) * 18} r={i % 2 ? 2.600 : 3.200} fill={i % 2 ? M : B} />)}<circle cx="24" cy="35" r="7" fill={B} /><circle cx="24" cy="35" r="3" fill={M} /></>,
  flowers: <><path d="M14 41V24M24 41V18M34 41V24" stroke={L} strokeWidth="2.500" />{flower(14, 21, 4, T)}{flower(24, 14, 5, B)}{flower(34, 21, 4, T)}</>,
  croton: <><path d="M24 30C14 27 9 19 10 10c7 3 12 9 14 20Z" fill={M} /><path d="M24 30c10-3 15-11 14-20-7 3-12 9-14 20Z" fill={B} /><path d="M24 30C19 21 19 12 24 5c5 7 5 16 0 25Z" fill={L} /><path d="M15 29h18l-3 13H18Z" fill={T} /></>,
  hibiscus: <><circle cx="24" cy="25" r="16" fill={L} /><path d="M24 40v4" stroke={W} strokeWidth="4" />{flower(18, 20, 4.500, M)}{flower(31, 24, 4.500, M)}{flower(21, 33, 4, M)}</>,
  oleander: <><path d="M24 43V12M24 34L13 18M24 34l11-16" stroke={L} strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M24 30c-5 0-8-2-10-6M24 30c5 0 8-2 10-6M24 38c-6 0-9-2-11-6M24 38c6 0 9-2 11-6" stroke={L} strokeWidth="3" fill="none" strokeLinecap="round" />{flower(24, 10, 4, P)}{flower(12, 16, 3.500, P)}{flower(36, 16, 3.500, P)}</>,
  waterLily: <><ellipse cx="24" cy="36" rx="19" ry="6" fill={L} /><path d="M24 33C13 32 9 26 9 19c6 1 10 4 12 8-1-6 0-12 3-17 3 5 4 11 3 17 2-4 6-7 12-8 0 7-4 13-15 14Z" fill={K} /><circle cx="24" cy="30" r="3" fill={B} /></>,
  reeds: <><path d="M14 43C15 30 13 20 10 12M21 43V10M28 43c0-12 1-22 4-29M35 43c0-8 1-14 4-20" stroke={L} strokeWidth="2.500" fill="none" strokeLinecap="round" /><path d="M21 8v9M31.500 13l-1.800 8" stroke={T} strokeWidth="5" strokeLinecap="round" /></>,
};
export const Picture = ({ id }: { id: ShopId }) => { const p = PICTURES[id as keyof typeof PICTURES]; return p ? <svg className="picture" viewBox="0 0 48 48" width="64" height="64" aria-hidden="true">{p}</svg> : null; };
