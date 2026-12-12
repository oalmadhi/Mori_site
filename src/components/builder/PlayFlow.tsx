/**
 * The card flow for the line-up builder: the same picture as `PlayFlow.astro` on a comp page, drawn from the
 * same styles (`.flow` in global.css). Keep the two in step.
 */
import { useId, useState } from 'react';
import type { FlowTile } from '../../lib/flow.ts';
import { Ico, img, link, type Lib } from './ui.tsx';

const describe = (tile: FlowTile) => {
  const parts = [tile.owner ? `${tile.owner} ${tile.name}` : tile.name, tile.kindLabel];
  if (tile.cost !== undefined) parts.push(`${tile.cost} ${tile.costUnit}`);
  return `${parts.join(', ')}. ${tile.html ? 'Show the card text' : 'Read the full text'}`;
};

export default function PlayFlow({ lib, tiles }: { lib: Lib; tiles: FlowTile[] }) {
  const wrapAt = tiles.length === 4 ? 2 : tiles.length >= 5 ? 3 : 0;
  const uid = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string, show: boolean) => {
    const next = new Set(open);
    if (show) next.add(key);
    else next.delete(key);
    setOpen(next);
  };
  return (
    <div className="flow-wrap">
      <ol className="flow" data-steps={tiles.length} style={{ ['--flow-n' as string]: tiles.length }}>
        {tiles.map((tile, index) => {
          const tall = tile.artShape === 'tall';
          const face = (
            <>
              {tile.art && <img src={img(lib, tile.art)} alt="" width={tall ? 240 : 256} height={tall ? 600 : 256} loading="lazy" decoding="async" />}
              <span className="flow-plate">
                {tile.owner && <span className="flow-plate-owner">{tile.owner} </span>}
                <span className="flow-plate-name">{tile.name} </span>
              </span>
              <span className="flow-kind">{tile.kindLabel} </span>
              {tile.cost !== undefined && (
                <span className="flow-cost" data-unit={tile.costUnit} title={`Costs ${tile.cost} ${tile.costUnit}`}>
                  {tile.cost}
                </span>
              )}
            </>
          );
          const key = `${index}-${tile.owner ?? ''}-${tile.name}`;
          const shown = open.has(key);
          const panel = `${uid}-${index}`;
          return (
            <li
              key={key}
              className="flow-step"
              data-realm={tile.realm}
              data-row-start={wrapAt > 0 && index > 0 && index % wrapAt === 0 ? '' : undefined}
              data-open={shown ? '' : undefined}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !shown) return;
                toggle(key, false);
                event.currentTarget.querySelector<HTMLElement>('button.flow-card')?.focus();
              }}
            >
              {index > 0 && (
                <span className="flow-arrow" aria-hidden="true">
                  <Ico name="arrow" size={20} className="flow-next" />
                  <Ico name="turn" size={20} className="flow-turn" />
                </span>
              )}
              {tile.html ? (
                <button type="button" className="flow-card" data-shape={tile.artShape} data-kind={tile.kind} aria-label={describe(tile)} aria-expanded={shown} aria-controls={panel} onClick={() => toggle(key, !shown)}>
                  {face}
                  <span className="flow-hint" aria-hidden="true" />
                </button>
              ) : tile.link ? (
                <a className="flow-card" data-shape={tile.artShape} data-kind={tile.kind} href={link(lib, tile.link)} aria-label={describe(tile)}>
                  {face}
                </a>
              ) : (
                <span className="flow-card" data-shape={tile.artShape} data-kind={tile.kind}>
                  {face}
                </span>
              )}
              {tile.html && (
                <div className="flow-desc" id={panel} hidden={!shown}>
                  <div className="flow-desc-head">
                    <p className="flow-desc-name">
                      {tile.name}
                      <span className="flow-sub">{[tile.owner, tile.kindLabel, tile.cost !== undefined ? `${tile.cost} ${tile.costUnit}` : undefined].filter(Boolean).join(' · ')}</span>
                    </p>
                    <button
                      type="button"
                      className="flow-desc-close"
                      aria-label={`Close the text of ${tile.name}`}
                      onClick={(event) => {
                        toggle(key, false);
                        event.currentTarget.closest('li')?.querySelector<HTMLElement>('button.flow-card')?.focus();
                      }}
                    >
                      <Ico name="close" size={16} />
                    </button>
                  </div>
                  {/* Built at build time by renderHtml, which escapes all game text. */}
                  <div className="flow-desc-text desc" tabIndex={0} role="group" aria-label={`Full text of ${tile.name}`} dangerouslySetInnerHTML={{ __html: tile.html }} />
                  {tile.link && (
                    <a className="flow-desc-more" href={link(lib, tile.link)}>
                      {tile.owner ? `Open on ${tile.owner}'s page` : 'Open on the Posses page'}
                    </a>
                  )}
                </div>
              )}
              <div className="flow-body">
                <p className="flow-goal" data-goal={tile.goal}>
                  <span className="flow-num">{index + 1}</span>
                  {tile.goalLabel}
                </p>
                <p className="flow-name">
                  {tile.name}
                  <span className="flow-sub">{tile.owner ? `${tile.owner} · ${tile.kindLabel}` : tile.kindLabel}</span>
                </p>
                <p className="flow-text">{tile.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
