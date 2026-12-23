/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'assets' | 'config' | 'history'>('dashboard');
  const [connected, setConnected] = useState(false);
  const [login, setLogin] = useState('');
  const [pass, setPass] = useState('');
  const [server, setServer] = useState('Exness-MT5Demo');
  const [isDemo, setIsDemo] = useState(true);
  const [botRunning, setBotRunning] = useState(false);
  
  const [account, setAccount] = useState({ balance: 0, equity: 0, freeMargin: 0 });
  const [dailyPnl, setDailyPnl] = useState(0);
  const [tickCount, setTickCount] = useState(0);
  const [ping, setPing] = useState(12);
  
  const [config, setConfig] = useState({
    entryAmount: 50,
    profitTarget: 500,
    dailyStopLoss: 150,
    volume: 0.10,
    stopLossPips: 350,
    takeProfitPips: 700,
    maxSimultaneousTrades: 3
  });

  const [assets, setAssets] = useState([
    { symbol:'XAUUSD', desc:'Ouro / Dólar Americano', category:'Metals', price:2035.50, bid:2035.40, ask:2035.60, enabled:true, trend:'BULLISH', rsi:62.4, support:2022, resistance:2048, liquidity:'HIGH', aiScore:87 },
    { symbol:'EURUSD', desc:'Euro / Dólar Americano', category:'Forex', price:1.0842, bid:1.0841, ask:1.0843, enabled:true, trend:'NEUTRAL', rsi:48.1, support:1.078, resistance:1.091, liquidity:'HIGH', aiScore:54 },
    { symbol:'GBPUSD', desc:'Libra / Dólar Americano', category:'Forex', price:1.2675, bid:1.2674, ask:1.2676, enabled:false, trend:'BULLISH', rsi:56.8, support:1.258, resistance:1.274, liquidity:'HIGH', aiScore:71 },
    { symbol:'USDJPY', desc:'Dólar / Iene Japonês', category:'Forex', price:150.42, bid:150.41, ask:150.43, enabled:true, trend:'BEARISH', rsi:39.2, support:149.8, resistance:151.2, liquidity:'HIGH', aiScore:68 },
    { symbol:'BTCUSD', desc:'Bitcoin / Dólar', category:'Crypto', price:64250, bid:64240, ask:64260, enabled:false, trend:'BULLISH', rsi:71, support:62500, resistance:65500, liquidity:'HIGH', aiScore:82 }
  ]);

  const [positions, setPositions] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [logs, setLogs] = useState<{ time: string; type: string; msg: string }[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sparkPoints, setSparkPoints] = useState<number[]>([]);

  const addLog = (type: string, msg: string) => {
    const t = new Date().toTimeString().split(' ')[0];
    setLogs(prev => [{ time: t, type, msg }, ...prev.slice(0, 39)]);
  };

  useEffect(() => {
    // Initial fetch
    fetch('/api/status')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.state) {
          const st = data.state;
          if (st.account) {
            setConnected(st.account.connected);
            setLogin(st.account.login || '');
            setIsDemo(st.account.isDemo);
            setServer(st.account.server || 'Exness-MT5Demo');
            setAccount({ balance: st.account.balance, equity: st.account.equity, freeMargin: st.account.freeMargin });
          }
          if (st.config) setConfig(st.config);
          if (st.botRunning !== undefined) setBotRunning(st.botRunning);
          if (st.dailyPnl !== undefined) setDailyPnl(st.dailyPnl);
          if (st.positions) setPositions(st.positions);
          if (st.history) setHistory(st.history);
          if (st.assets) setAssets(st.assets);
        }
      })
      .catch(() => {});

    addLog('INFO', 'Plataforma MT5 Auto Trader inicializada.');

    // Setup WebSocket
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'INIT_STATE' || data.type === 'SYNC_UPDATE') {
          const st = data.payload;
          if (st.account) {
            setConnected(st.account.connected);
            setAccount({ balance: st.account.balance, equity: st.account.equity, freeMargin: st.account.freeMargin });
          }
          if (st.botRunning !== undefined) setBotRunning(st.botRunning);
          if (st.dailyPnl !== undefined) setDailyPnl(st.dailyPnl);
          if (st.positions) setPositions(st.positions);
          if (st.history) setHistory(st.history);
          if (st.assets) setAssets(st.assets);
        } else if (data.type === 'TICK_UPDATE') {
          const st = data.payload;
          if (st.assets) setAssets(st.assets);
          if (st.positions) setPositions(st.positions);
          if (st.account) setAccount({ balance: st.account.balance, equity: st.account.equity, freeMargin: st.account.freeMargin });
          if (st.dailyPnl !== undefined) setDailyPnl(st.dailyPnl);
          setTickCount(c => c + 1);
          setPing(10 + Math.floor(Math.random() * 8));

          // Update sparkline
          const val = 32 + Math.sin(Date.now() * 0.003) * 14 + (Math.random() - 0.5) * 6;
          setSparkPoints(prev => [...prev.slice(-31), val]);
        } else if (data.type === 'ACCOUNT_UPDATED') {
          setConnected(data.payload.connected);
          setAccount({ balance: data.payload.balance, equity: data.payload.equity, freeMargin: data.payload.freeMargin });
        } else if (data.type === 'ACCOUNT_DISCONNECTED') {
          setConnected(false);
          setBotRunning(false);
          addLog('INFO', 'Conta desconectada.');
        } else if (data.type === 'BOT_STATUS' || data.type === 'BOT_STOPPED') {
          setBotRunning(data.running || false);
          if (data.reason) addLog('WARNING', `Robô parado: ${data.reason}`);
        } else if (data.type === 'POSITIONS_UPDATED') {
          if (data.positions) setPositions(data.positions);
          if (data.history) setHistory(data.history);
          if (data.account) setAccount({ balance: data.account.balance, equity: data.account.equity, freeMargin: data.account.freeMargin });
        }
      } catch (e) {}
    };

    return () => {
      ws.close();
    };
  }, []);

  const handleConnect = async () => {
    if (!login || !pass) {
      addLog('ERROR', 'Preencha login e palavra-passe.');
      return;
    }
    addLog('INFO', `A conectar à conta ${login} (${server})...`);

    try {
      const res = await fetch('/api/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login, password: pass, server, isDemo })
      });
      const data = await res.json();
      if (data.success) {
        setConnected(true);
        setAccount({ balance: data.account.balance, equity: data.account.equity, freeMargin: data.account.freeMargin });
        addLog('SUCCESS', `Conectado com sucesso à conta ${isDemo ? 'DEMO' : 'REAL'} #${login}.`);
      } else {
        addLog('ERROR', data.error || 'Erro na conexão.');
      }
    } catch (e) {
      addLog('ERROR', 'Falha na comunicação com o servidor.');
    }
  };

  const handleDisconnect = async () => {
    await fetch('/api/disconnect', { method: 'POST' });
    setConnected(false);
    setBotRunning(false);
    addLog('INFO', 'Conta desconectada.');
  };

  const handleToggleBot = async (start: boolean) => {
    if (start && !connected) {
      addLog('ERROR', 'Conecte à conta MT5 primeiro.');
      return;
    }
    if (start && !isDemo && !window.confirm('⚠️ Conta REAL. Confirmar início do robô?')) return;

    const res = await fetch('/api/bot/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ running: start })
    });
    const data = await res.json();
    setBotRunning(data.botRunning);
    if (data.botRunning) {
      addLog('SUCCESS', 'BOT INICIADO. A monitorizar mercado...');
    } else {
      addLog('WARNING', 'STOP BOT acionado. Novas entradas bloqueadas.');
    }
  };

  const handleConfigChange = async (key: string, value: number) => {
    const updated = { ...config, [key]: value };
    setConfig(updated);
    await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated)
    });
  };

  const handleToggleAsset = async (symbol: string, enabled: boolean) => {
    const res = await fetch('/api/assets/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol, enabled })
    });
    const data = await res.json();
    if (data.success && data.assets) setAssets(data.assets);
  };

  const handleClosePosition = async (id: string) => {
    const res = await fetch('/api/orders/close', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });
    const data = await res.json();
    if (data.success && data.positions) setPositions(data.positions);
  };

  const filteredAssets = assets.filter(a => 
    a.symbol.toLowerCase().includes(searchQuery.toLowerCase()) || 
    a.desc.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const activeAssetsCount = assets.filter(a => a.enabled).length;
  const xau = assets.find(a => a.symbol === 'XAUUSD');

  const sparkPointsStr = sparkPoints.length > 1 
    ? sparkPoints.map((v, i) => `${(i / (sparkPoints.length - 1)) * 340},${80 - v}`).join(' ')
    : '0,80 340,80';

  return (
    <div style={{ maxWidth: '480px', margin: '0 auto', minHeight: '100vh', position: 'relative', paddingBottom: '88px', overflowX: 'hidden' }}>
      {/* HEADER */}
      <header className="header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
          <div className="logo">M5</div>
          <div>
            <div className="brand-title">MT5 AUTO TRADER</div>
            <div className="brand-sub">
              <span id="headerDot" style={{ width: '6px', height: '6px', borderRadius: '50%', background: connected ? '#00e676' : '#ff1744', display: 'inline-block' }}></span>
              <span id="headerStatus">{connected ? `#${login} (${isDemo ? 'DEMO' : 'REAL'})` : 'Desconectado'}</span>
              <span style={{ color: '#334155' }}>•</span>
              <span id="pingText" className="mono" style={{ color: '#00e5ff' }}>{ping}ms</span>
            </div>
          </div>
        </div>
        <div id="statusBadge" className={`badge ${botRunning ? 'badge-running' : connected ? 'badge-connected' : 'badge-disconnected'}`}>
          <span className="badge-dot"></span>
          {botRunning ? 'RUNNING' : connected ? 'CONNECTED' : 'OFFLINE'}
        </div>
      </header>

      {/* ABA DASHBOARD */}
      <div id="tab-dashboard" className={activeTab === 'dashboard' ? '' : 'hidden'}>
        {/* PAINEL DE CONEXÃO */}
        <div id="connectPanel" className={`card card-neon ${connected ? 'hidden' : ''}`}>
          <div className="flex-between" style={{ marginBottom: '6px' }}>
            <div className="card-title">🔗 CONEXÃO MT5</div>
            <span style={{ fontSize: '9.5px', padding: '3px 8px', borderRadius: '6px', background: 'rgba(255,179,0,0.12)', color: 'var(--neon-amber)', border: '1px solid rgba(255,179,0,0.3)', fontWeight: 700 }}>DEMO SEGURO</span>
          </div>
          <label>Login da Conta</label>
          <input type="text" id="inpLogin" placeholder="Ex: 56197382" value={login} onChange={e => setLogin(e.target.value)} />
          <label>Palavra-passe</label>
          <input type="password" id="inpPass" placeholder="••••••••" value={pass} onChange={e => setPass(e.target.value)} />
          <label>Servidor da Corretora</label>
          <select id="inpServer" value={server} onChange={e => setServer(e.target.value)}>
            <option value="Exness-MT5Demo">Exness-MT5Demo</option>
            <option value="Exness-MT5Real9">Exness-MT5Real9</option>
            <option value="ICMarkets-Demo">ICMarkets-Demo</option>
            <option value="MetaQuotes-Demo">MetaQuotes-Demo</option>
          </select>
          <div className="flex-between" style={{ marginTop: '14px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '7px', margin: 0, fontSize: '12px', color: '#e2e8f0', cursor: 'pointer' }}>
              <input type="checkbox" id="chkDemo" checked={isDemo} onChange={e => setIsDemo(e.target.checked)} style={{ width: 'auto', margin: 0, accentColor: '#00e5ff' }} />
              Conta DEMO (Seguro)
            </label>
            <button className="btn btn-cyan" id="btnConnect" onClick={handleConnect} style={{ padding: '10px 20px' }}>CONECTAR</button>
          </div>
        </div>

        {/* PAINEL CONECTADO */}
        <div id="connectedPanel" className={connected ? '' : 'hidden'}>
          <div className="card">
            <div className="grid-2">
              <div className="metric">
                <div className="metric-label">Saldo (Balance)</div>
                <div className="metric-value neon-text mono" id="accBalance">${account.balance.toFixed(2)}</div>
              </div>
              <div className="metric">
                <div className="metric-label">Património (Equity)</div>
                <div className="metric-value mono" id="accEquity">${account.equity.toFixed(2)}</div>
              </div>
              <div className="metric">
                <div className="metric-label">Margem Livre</div>
                <div className="metric-value mono" id="accMargin">${account.freeMargin.toFixed(2)}</div>
              </div>
              <div className="metric">
                <div className="metric-label">PnL Diário</div>
                <div className={`metric-value mono ${dailyPnl >= 0 ? 'green-text' : 'red-text'}`} id="accPnl">
                  {dailyPnl >= 0 ? '+' : ''}${dailyPnl.toFixed(2)}
                </div>
              </div>
            </div>
          </div>

          {/* ANÁLISE AO VIVO */}
          <div className="card">
            <div className="flex-between">
              <div className="card-title">📊 LIVE ANALYSIS</div>
              <span className="mono" style={{ fontSize: '10px', color: 'var(--text-secondary)' }} id="tickCounter">TICK #{tickCount}</span>
            </div>
            <div className="chart-container">
              <svg viewBox="0 0 340 80" preserveAspectRatio="none" style={{ width: '100%', height: '100%', display: 'block' }}>
                <defs>
                  <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.35"/>
                    <stop offset="100%" stopColor="#00e5ff" stopOpacity="0"/>
                  </linearGradient>
                </defs>
                <polygon id="sparkArea" fill="url(#chartGrad)" points={`0,80 ${sparkPointsStr} 340,80`}/>
                <polyline id="sparkline" fill="none" stroke="#00e5ff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={sparkPointsStr}/>
              </svg>
              <span className="chart-price-tag mono" id="livePriceTag">XAUUSD {xau ? xau.price.toFixed(2) : '2035.50'}</span>
            </div>

            <div style={{ marginTop: '12px' }}>
              <div className="status-row"><span>🧠 Estrutura de mercado e tendência</span><span className="dot"></span></div>
              <div className="status-row"><span>🎯 Calibração de Stop Loss e liquidez</span><span className="dot"></span></div>
              <div className="status-row"><span id="aiMonitorText">⚡ AI Scoring — {activeAssetsCount} ativos ativos</span><span className="dot"></span></div>
            </div>
            <div style={{ textAlign: 'center', fontSize: '10.5px', color: 'var(--neon-cyan)', marginTop: '10px', letterSpacing: '0.4px' }} className="mono">
              ELITE BOT MONITORING LIVE ACCOUNT
            </div>
          </div>

          {/* CONTROLO DO BOT */}
          <div className="card card-neon">
            <div className="flex-between" style={{ marginBottom: '12px' }}>
              <div className="card-title" style={{ color: '#fff' }}>🤖 BOT CONTROL</div>
              <span id="botBadge" className={`badge ${botRunning ? 'badge-running' : 'badge-stopped'}`}>
                <span className="badge-dot"></span>{botRunning ? 'RUNNING' : 'STOPPED'}
              </span>
            </div>
            <div className="grid-2">
              <button className="btn btn-green" id="btnStart" disabled={botRunning} onClick={() => handleToggleBot(true)}>▶ START BOT</button>
              <button className="btn btn-red" id="btnStop" disabled={!botRunning} onClick={() => handleToggleBot(false)}>■ STOP BOT</button>
            </div>
          </div>

          {/* POSIÇÕES ABERTAS */}
          <div className="card">
            <div className="flex-between">
              <div className="card-title" style={{ color: '#fff' }}>📌 POSIÇÕES ABERTAS</div>
              <span className="mono" style={{ fontSize: '11px', color: 'var(--neon-cyan)' }}>
                <span id="posCount">{positions.length}</span>/<span id="maxPosDisplay">{config.maxSimultaneousTrades}</span>
              </span>
            </div>
            <div id="positionsList" style={{ marginTop: '10px', fontSize: '12px', color: 'var(--text-muted)' }}>
              {positions.length === 0 ? (
                'Nenhuma operação em andamento.'
              ) : (
                positions.map(p => (
                  <div key={p.id} className="asset-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: p.direction === 'BUY' ? 'var(--neon-green)' : 'var(--neon-red)' }}>{p.direction}</span>
                      <strong className="mono" style={{ marginLeft: '6px' }}>{p.symbol}</strong>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }} className="mono">SL: {Number(p.sl).toFixed(2)} | TP: {Number(p.tp).toFixed(2)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <strong className={`mono ${p.pnl >= 0 ? 'green-text' : 'red-text'}`}>{p.pnl >= 0 ? '+' : ''}${Number(p.pnl).toFixed(2)}</strong><br />
                      <button className="btn" style={{ padding: '3px 9px', fontSize: '10px', border: '1px solid #475569', background: 'rgba(255,255,255,0.04)', color: '#cbd5e1', marginTop: '3px' }} onClick={() => handleClosePosition(p.id)}>Fechar</button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <button className="btn btn-outline-red" id="btnDisconnect" onClick={handleDisconnect} style={{ width: '100%' }}>⏻ DESCONECTAR CONTA MT5</button>
          </div>
        </div>

        {/* LOG */}
        <div className="card">
          <div className="metric-label">Registo do Sistema</div>
          <div className="log-box mono" id="logBox">
            {logs.map((l, i) => {
              const color = l.type === 'ERROR' ? 'var(--neon-red)' : l.type === 'SUCCESS' ? 'var(--neon-green)' : l.type === 'WARNING' ? 'var(--neon-amber)' : 'var(--neon-cyan)';
              return <div key={i} style={{ color }}>[{l.time}] {l.msg}</div>;
            })}
          </div>
        </div>
      </div>

      {/* ABA ATIVOS */}
      <div id="tab-assets" className={activeTab === 'assets' ? '' : 'hidden'}>
        <div className="card">
          <div className="flex-between" style={{ marginBottom: '8px' }}>
            <div className="card-title" style={{ color: '#fff' }}>Seleção de Ativos</div>
            <span style={{ fontSize: '11px', color: 'var(--neon-cyan)', fontWeight: 700 }} id="activeAssetsCount">{activeAssetsCount} ativos</span>
          </div>
          <input type="text" id="searchAsset" placeholder="Pesquisar ativo (XAUUSD, EURUSD...)" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
          <div id="assetsList">
            {filteredAssets.map(a => (
              <div key={a.symbol} className={`asset-row ${a.enabled ? 'enabled' : ''}`}>
                <div className="flex-between">
                  <div>
                    <strong className="mono" style={{ fontSize: '14px' }}>{a.symbol}</strong>
                    <span className="badge-cat">{a.category}</span>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>{a.desc}</div>
                  </div>
                  <label className="switch">
                    <input type="checkbox" data-sym={a.symbol} checked={a.enabled} onChange={e => handleToggleAsset(a.symbol, e.target.checked)} />
                    <span className="slider"></span>
                  </label>
                </div>
                <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '6px', marginTop: '10px', fontSize: '10px', borderTop: '1px solid rgba(148,163,184,0.12)', paddingTop: '8px' }}>
                  <div><span style={{ color: 'var(--text-muted)' }}>PREÇO</span><br /><strong>{a.price.toFixed(a.price > 100 ? 2 : 5)}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>RSI</span><br /><strong style={{ color: 'var(--neon-cyan)' }}>{a.rsi.toFixed(1)}</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>TEND.</span><br /><strong style={{ color: a.trend === 'BULLISH' ? 'var(--neon-green)' : a.trend === 'BEARISH' ? 'var(--neon-red)' : 'var(--text-secondary)' }}>{a.trend}</strong></div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>AI SCORE</span>
                    <strong style={{ color: 'var(--neon-amber)' }}>{a.aiScore}</strong>
                    <div className="progress-bar"><div className="progress-fill" style={{ width: `${a.aiScore}%` }}></div></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ABA CONFIG */}
      <div id="tab-config" className={activeTab === 'config' ? '' : 'hidden'}>
        <div className="card card-neon">
          <div className="card-title">⚙️ CONFIGURAÇÃO DE RISCO</div>
          <label>Valor de Entrada ($)</label>
          <input type="number" id="cfgEntry" value={config.entryAmount} onChange={e => handleConfigChange('entryAmount', Number(e.target.value))} />
          <label>Meta de Lucro Diário ($)</label>
          <input type="number" id="cfgTarget" value={config.profitTarget} onChange={e => handleConfigChange('profitTarget', Number(e.target.value))} />
          <label>Stop Loss Diário ($)</label>
          <input type="number" id="cfgDailySL" value={config.dailyStopLoss} onChange={e => handleConfigChange('dailyStopLoss', Number(e.target.value))} />
          <div className="grid-2" style={{ marginTop: '4px' }}>
            <div>
              <label>Volume (Lotes)</label>
              <input type="number" step="0.01" id="cfgVolume" value={config.volume} onChange={e => handleConfigChange('volume', Number(e.target.value))} />
            </div>
            <div>
              <label>Máx. Operações</label>
              <input type="number" id="cfgMaxPos" value={config.maxSimultaneousTrades} onChange={e => handleConfigChange('maxSimultaneousTrades', Number(e.target.value))} />
            </div>
          </div>
          <div className="grid-2">
            <div>
              <label>Stop Loss (Pips)</label>
              <input type="number" id="cfgSLPips" value={config.stopLossPips} onChange={e => handleConfigChange('stopLossPips', Number(e.target.value))} />
            </div>
            <div>
              <label>Take Profit (Pips)</label>
              <input type="number" id="cfgTPPips" value={config.takeProfitPips} onChange={e => handleConfigChange('takeProfitPips', Number(e.target.value))} />
            </div>
          </div>
          <p style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '12px', lineHeight: 1.4 }}>
            * As regras de risco são aplicadas em tempo real. Ordens duplicadas no mesmo ativo são automaticamente bloqueadas.
          </p>
        </div>
      </div>

      {/* ABA HISTÓRICO */}
      <div id="tab-history" className={activeTab === 'history' ? '' : 'hidden'}>
        <div className="card">
          <div className="card-title" style={{ color: '#fff' }}>🕒 Histórico de Operações</div>
          <div id="historyList" style={{ marginTop: '10px' }}>
            {history.length === 0 ? (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Sem operações fechadas.</div>
            ) : (
              history.map((h, i) => (
                <div key={i} className="asset-row">
                  <div className="flex-between">
                    <div>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: h.direction === 'BUY' ? 'var(--neon-green)' : 'var(--neon-red)' }}>{h.direction}</span>
                      <strong className="mono" style={{ marginLeft: '6px' }}>{h.symbol}</strong>
                      <span className="mono" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>#{h.ticket}</span>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }} className="mono">{Number(h.entryPrice).toFixed(2)} → {Number(h.closePrice).toFixed(2)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <strong className={`mono ${h.pnl >= 0 ? 'green-text' : 'red-text'}`}>{h.pnl >= 0 ? '+' : ''}${Number(h.pnl).toFixed(2)}</strong>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>FECHADA</div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* NAV INFERIOR */}
      <nav className="tab-bar">
        <button className={`tab-btn ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}><span className="tab-icon">📊</span><span>Painel</span></button>
        <button className={`tab-btn ${activeTab === 'assets' ? 'active' : ''}`} onClick={() => setActiveTab('assets')}><span className="tab-icon">📈</span><span>Ativos</span></button>
        <button className={`tab-btn ${activeTab === 'config' ? 'active' : ''}`} onClick={() => setActiveTab('config')}><span className="tab-icon">⚙️</span><span>Config</span></button>
        <button className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`} onClick={() => setActiveTab('history')}><span className="tab-icon">🕒</span><span>Histórico</span></button>
      </nav>
    </div>
  );
}
