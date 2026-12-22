import { useEffect, useMemo, useState } from 'react';
import { ChartSpline, ChevronLeft, ChevronRight, Info, Pause, Play, Radio, RotateCcw } from 'lucide-react';
import { winChances } from '../probability';
import { describeBall } from '../commentary';
import './timeline.css';

export function useTimeline(balls) {
  const [seq, select] = useState(null);
  const [playing, play] = useState(false);
  const cursor = seq === null ? -1 : balls.findIndex((b) => b.seq === seq);
  const replay = cursor >= 0;
  const index = replay ? cursor : balls.length - 1;
  const last = balls.length - 1;
  function seek(at, auto = false) {
    select(at >= last ? null : balls[at].seq);
    play(auto && at < last);
  }
  useEffect(() => {
    if (!playing || !replay) return;
    const id = setTimeout(() => seek(index + 1, true), 1250);
    return () => clearTimeout(id);
    // Live deliveries and commentary edits must not restart the playback timer.
  }, [index, playing, replay]);
  return { replay, index, seek, playing: playing && replay, play };
}

const cache = new WeakMap();
function estimate(b) {
  if (!cache.has(b)) cache.set(b, winChances(b));
  return cache.get(b);
}

function plot(balls) {
  const values = balls.map(estimate);
  const x = (i) => balls.length === 1 ? 100 : i * 100 / (balls.length - 1);
  const line = (team) => values.map((p, i) => x(i) + ',' + (100 - p[team])).join(' ');
  const split = balls.findIndex((b) => b.innings === 2);
  return { values, x, india: line('india'), australia: line('australia'), split };
}

export default function Timeline({ balls, timeline, language, status }) {
  const [info, explain] = useState(false);
  const { replay, index, playing, play, seek } = timeline;
  const { values, x, india, australia, split } = useMemo(() => plot(balls), [balls]);
  const chance = values[index];
  const b = balls[index];
  const last = balls.length - 1;
  const team = b.innings === 1 ? 'AUS' : 'IND';
  const label = team + ' ' + b.total_runs + '/' + b.total_wickets + ' · ' + b.overs + ' ov';
  const position = x(index) + '%';
  function toggle() {
    if (!replay) seek(0, true);
    else play(!playing);
  }
  return (
    <section className="panel timeline" id="timeline" aria-label="Match timeline">
      <div className="chartTitle">
        <h2><ChartSpline />Win probability</h2>
        <button className="explain" aria-expanded={info} onClick={() => explain(!info)}
          aria-label="About win probability"><Info /></button>
        <div className="legend">
          <span className="ind"><i />IND <b>{chance.india}%</b></span>
          <span className="aus"><i />AUS <b>{chance.australia}%</b></span>
          <span>Tie <b>{chance.tie}%</b></span>
        </div>
      </div>
      {info && <p className="chartNote">
        Estimates from 2,048 simulations per delivery using the score, wickets, balls left and
        free hits. Rounded to whole percentages. Drag the graph or use the arrow keys to replay.
      </p>}
      <div className="plot">
        <div className="scale" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
        <div className="graph">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {['india', 'australia'].map((country) => {
              const points = country === 'india' ? india : australia;
              return <g key={country} className={country === 'india' ? 'ind' : 'aus'}>
                <polygon points={'0,100 ' + points + ' 100,100'} fill="currentColor" opacity=".065" />
                <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.1"
                  strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </g>;
            })}
          </svg>
          {split > 0 && <span className="inningsLine" style={{ left: x(split) + '%' }} />}
          {replay && <span className="future" style={{ left: position }} />}
          <span className="marker" style={{ left: position }}>
            <i className="ind" style={{ top: 100 - chance.india + '%' }} />
            <i className="aus" style={{ top: 100 - chance.australia + '%' }} />
          </span>
          <input type="range" min="0" max={last} value={index} disabled={!last}
            aria-label="Replay delivery" aria-valuetext={label + ' · ' + describeBall(b, language)}
            onChange={(e) => seek(Number(e.target.value))} />
        </div>
      </div>
      <div className="transport">
        <button disabled={!index} aria-label="Previous delivery" onClick={() => seek(index - 1)}>
          <ChevronLeft />
        </button>
        <button className="transportPlay" disabled={!last} onClick={toggle}
          aria-label={playing ? 'Pause replay' : 'Play replay'}>
          {playing ? <Pause /> : replay ? <Play /> : <RotateCcw />}
          {!replay && <span>Replay</span>}
        </button>
        <button disabled={index === last} aria-label="Next delivery" onClick={() => seek(index + 1)}>
          <ChevronRight />
        </button>
        <span className="position">{label}</span>
        <button className="toLive" disabled={!replay} onClick={() => seek(last)}>
          <Radio />{replay ? (status === 'Live' ? 'Go live' : 'Latest') : status}
        </button>
      </div>
      {replay && <p className="replayCaption" lang={language}>
        <b>{b.bowler} → {b.batsman}</b> {describeBall(b, language)}
      </p>}
    </section>
  );
}
