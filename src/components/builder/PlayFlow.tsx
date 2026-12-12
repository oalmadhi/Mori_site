/**
 * The card flow for the line-up builder: the same picture as `PlayFlow.astro` on a comp page, drawn from the
 * same styles (`.flow` in global.css). Keep the two in step.
 */
import type { FlowTile } from '../../lib/flow.ts';
import { Ico, img, link, type Lib } from './ui.tsx';

const describe = (tile: FlowTile) => {
  const parts = [tile.owner ? `${tile.owner} ${tile.name}` : tile.name, tile.kindLabel];
  if (tile.cost !== undefined) parts.push(`${tile.cost} ${tile.costUnit}`);
  return `${parts.join(', ')}. Read the full text`;
};

export default function PlayFlow({ lib, tiles }: { lib: Lib; tiles: FlowTile[] }) {
  const wrapAt = tiles.length === 4 ? 2 : tiles.length >= 5 ? 3 : 0;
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
          return (
            <li key={`${index}-${tile.name}`} className="flow-step" data-realm={tile.realm} data-row-start={wrapAt > 0 && index > 0 && index % wrapAt === 0 ? '' : undefined}>
              {index > 0 && (
                <span className="flow-arrow" aria-hidden="true">
                  <Ico name="arrow" size={20} className="flow-next" />
                  <Ico name="turn" size={20} className="flow-turn" />
                </span>
              )}
              {tile.link ? (
                <a className="flow-card" data-shape={tile.artShape} data-kind={tile.kind} href={link(lib, tile.link)} aria-label={describe(tile)}>
                  {face}
                </a>
              ) : (
                <span className="flow-card" data-shape={tile.artShape} data-kind={tile.kind}>
                  {face}
                </span>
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
