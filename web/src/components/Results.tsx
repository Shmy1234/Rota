function Evidence() {
  return (
    <div className="results-evidence">
      <article className="panel">
        <p className="eyebrow">simulated · seeded histories, in-memory ledger</p>
        <p className="result-value">200</p>
        <h2>Randomized offline histories converge</h2>
        <p>No hard-constraint violation, no lost edit, same seed gives same log.</p>
        <p className="result-foot">Engine acceptance tests: <strong>14 of 14</strong> · 9 scenarios</p>
      </article>
      <article className="panel">
        <p className="eyebrow">measured · Node tests</p>
        <p className="result-value">190 of 190</p>
        <h2>Passing (0 failures)</h2>
        <p>Includes 11 PostgreSQL HTTP tests and 10 solver and publishing tests. Five Jest Expo screen tests also passed.</p>
        <p className="result-foot mono">npm test</p>
      </article>
      <article className="panel">
        <p className="eyebrow">measured · in-process Fastify server</p>
        <p className="result-value result-verdict">One confirmed</p>
        <h2>One rejected: <code>capacity_full</code></h2>
        <p>Concurrent claim race over HTTP: two offline clients, one slot.</p>
        <p className="result-foot">Local Chrome demo: first phone to reconnect confirmed in both orders.</p>
      </article>
    </div>
  );
}

function SupportingResults() {
  return (
    <dl className="results-support panel" aria-label="Additional measured results from README">
      <div><dt>measured · unit, server, web-logic</dt><dd>125 of 125 passing</dd></div>
      <div><dt>measured · companion, no device</dt><dd>1 of 1 passing</dd></div>
      <div><dt>measured · 200-history test</dt><dd>6.3 s <span>one run, Windows 11, Node 26.13.1; other work running, not CI</span></dd></div>
      <div><dt>measured · Chrome + axe-core</dt><dd>0 of 28 checks <span>with axe WCAG 2.x A/AA violations or horizontal overflow; 1440 px and 375 px</span></dd></div>
    </dl>
  );
}

function ConflictSummary() {
  return (
    <section className="panel results-conflict" aria-labelledby="conflict-title">
      <h2 id="conflict-title">One ledger. One total order. The same schedule everywhere.</h2>
      <ol className="conflict-flow">
        <li><strong>Offline claims</strong><span>Cal and Dee queue claims locally. Both stay pending.</span></li>
        <li><strong>Server orders arrivals</strong><span>The ledger checks exclusive actions in one total order, whatever device clocks say.</span></li>
        <li><strong>Server gives verdicts</strong><span>First arrival takes the slot. The other gets <code>capacity_full</code>.</span></li>
        <li><strong>Replicas converge</strong><span>Both pull the same ordered log and show the same confirmed holder.</span></li>
      </ol>
      <p className="muted">A phone never shows a claim as confirmed until it has the server's verdict. Resubmitting an operation leaves its outcome unchanged.</p>
    </section>
  );
}

export function Results() {
  return (
    <section aria-labelledby="results-title">
      <p className="eyebrow">Evidence from the README Results table</p>
      <h1 id="results-title">Offline claims. Verified outcomes.</h1>
      <p className="lede">Simulated convergence evidence and measured checks, with their scope kept visible. Recorded results, not a live test run.</p>
      <Evidence />
      <SupportingResults />
      <ConflictSummary />
      <p className="muted results-scope">Local verification used PostgreSQL 18 and one CPU solver worker. No device run yet. Offline connection is simulated in the demo. Axe alone does not establish WCAG conformance.</p>
    </section>
  );
}
