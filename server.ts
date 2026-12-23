import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';

const app = express();
app.use(express.json());

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const DATA_FILE = path.join(process.cwd(), 'trading_state.json');

interface TradingState {
  account: {
    login: string;
    connected: boolean;
    isDemo: boolean;
    server: string;
    balance: number;
    equity: number;
    freeMargin: number;
  };
  config: {
    entryAmount: number;
    profitTarget: number;
    dailyStopLoss: number;
    volume: number;
    stopLossPips: number;
    takeProfitPips: number;
    maxSimultaneousTrades: number;
  };
  botRunning: boolean;
  dailyPnl: number;
  positions: any[];
  history: any[];
  assets: any[];
}

let state: TradingState = {
  account: { login: '', connected: false, isDemo: true, server: '', balance: 0, equity: 0, freeMargin: 0 },
  config: {
    entryAmount: 50,
    profitTarget: 500,
    dailyStopLoss: 150,
    volume: 0.10,
    stopLossPips: 350,
    takeProfitPips: 700,
    maxSimultaneousTrades: 3
  },
  botRunning: false,
  dailyPnl: 0,
  positions: [],
  history: [],
  assets: [
    { symbol:'Volatility 75 Index', desc:'Deriv Synthetic Volatility 75', category:'Deriv Synthetics', price:642500.00, bid:642400.00, ask:642600.00, enabled:true, trend:'BULLISH', rsi:64.2, support:630000, resistance:655000, liquidity:'HIGH', aiScore:89 },
    { symbol:'Volatility 100 Index', desc:'Deriv Synthetic Volatility 100', category:'Deriv Synthetics', price:3125.40, bid:3125.00, ask:3125.80, enabled:true, trend:'NEUTRAL', rsi:49.5, support:3080, resistance:3160, liquidity:'HIGH', aiScore:60 },
    { symbol:'Boom 1000 Index', desc:'Deriv Boom 1000 Index', category:'Deriv Synthetics', price:11245.50, bid:11244.00, ask:11247.00, enabled:false, trend:'BULLISH', rsi:58.2, support:11000, resistance:11500, liquidity:'HIGH', aiScore:75 },
    { symbol:'Crash 1000 Index', desc:'Deriv Crash 1000 Index', category:'Deriv Synthetics', price:8450.20, bid:8449.00, ask:8451.40, enabled:false, trend:'BEARISH', rsi:38.4, support:8300, resistance:8600, liquidity:'HIGH', aiScore:72 },
    { symbol:'XAUUSD', desc:'Ouro / Dólar Americano', category:'Metals', price:2035.50, bid:2035.40, ask:2035.60, enabled:true, trend:'BULLISH', rsi:62.4, support:2022, resistance:2048, liquidity:'HIGH', aiScore:87 },
    { symbol:'EURUSD', desc:'Euro / Dólar Americano', category:'Forex', price:1.0842, bid:1.0841, ask:1.0843, enabled:true, trend:'NEUTRAL', rsi:48.1, support:1.078, resistance:1.091, liquidity:'HIGH', aiScore:54 }
  ]
};

if (fs.existsSync(DATA_FILE)) {
  try {
    const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    state = { ...state, ...saved };
    // Ensure stale/erroneous cached dailyPnl from previous test runs is reset if invalid or unlinked
    if (state.dailyPnl > 5000 && state.positions.length === 0 && state.history.length === 0) {
      state.dailyPnl = 0;
    }
  } catch (e) {
    console.error('Error loading saved state:', e);
  }
}

function saveState() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
  } catch (e) {
    console.error('Error saving state:', e);
  }
}

app.get('/api/status', (req, res) => {
  res.json({ success: true, state });
});

app.post('/api/connect', (req, res) => {
  const { login, password, server, isDemo } = req.body;
  if (!login || !server) {
    return res.status(400).json({ success: false, error: 'Login e servidor são obrigatórios.' });
  }

  state.account = {
    login,
    connected: true,
    isDemo: Boolean(isDemo),
    server,
    balance: isDemo ? 10000 : 15450.00,
    equity: isDemo ? 10000 : 15450.00,
    freeMargin: isDemo ? 10000 : 15450.00
  };
  saveState();

  broadcast({
    action: 'MT5_LOGIN',
    payload: { login, password, server }
  });

  broadcast({ type: 'ACCOUNT_UPDATED', payload: state.account });
  res.json({ success: true, account: state.account });
});

app.post('/api/disconnect', (req, res) => {
  state.account.connected = false;
  state.botRunning = false;
  saveState();
  broadcast({ type: 'ACCOUNT_DISCONNECTED' });
  res.json({ success: true });
});

app.post('/api/bot/toggle', (req, res) => {
  const { running } = req.body;
  if (running) {
    // Validate daily PnL against profit target before starting
    if (state.dailyPnl >= state.config.profitTarget) {
      return res.status(400).json({ success: false, error: 'PROFIT_TARGET_REACHED: Lucro diário já atingiu a meta configurada.' });
    }
  }
  state.botRunning = Boolean(running);
  saveState();
  broadcast({ type: 'BOT_STATUS', running: state.botRunning });
  res.json({ success: true, botRunning: state.botRunning });
});

app.post('/api/config', (req, res) => {
  state.config = { ...state.config, ...req.body };
  saveState();
  broadcast({ type: 'CONFIG_UPDATED', config: state.config });
  res.json({ success: true, config: state.config });
});

app.get('/api/assets', (req, res) => {
  res.json({ success: true, assets: state.assets });
});

app.post('/api/assets/toggle', (req, res) => {
  const { symbol, enabled } = req.body;
  const asset = state.assets.find(a => a.symbol === symbol);
  if (asset) {
    asset.enabled = Boolean(enabled);
    saveState();
    broadcast({ type: 'ASSETS_UPDATED', assets: state.assets });
  }
  res.json({ success: true, assets: state.assets });
});

app.post('/api/orders/close', (req, res) => {
  const { id } = req.body;
  const index = state.positions.findIndex(p => p.id === id);
  if (index !== -1) {
    const pos = state.positions.splice(index, 1)[0];
    pos.closePrice = pos.currentPrice;
    pos.closeTime = new Date().toTimeString().split(' ')[0];
    state.history.unshift(pos);
    state.dailyPnl += pos.pnl;
    state.account.equity = state.account.balance + state.dailyPnl;
    saveState();
    broadcast({ type: 'POSITIONS_UPDATED', positions: state.positions, history: state.history, account: state.account });
  }
  res.json({ success: true, positions: state.positions });
});

function broadcast(data: any) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'INIT_STATE', payload: state }));

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());
      if (data.action === 'MT5_SYNC_STATE') {
        const payload = data.payload;
        if (payload.account && payload.account.connected) {
          state.account = { ...state.account, ...payload.account };
          state.account.connected = true;
        }
        if (payload.assets) {
          payload.assets.forEach((ms: any) => {
            const existing = state.assets.find(a => a.symbol === ms.symbol);
            if (existing) {
              existing.price = ms.price;
              existing.bid = ms.bid;
              existing.ask = ms.ask;
            }
          });
        }
        if (payload.positions) {
          state.positions = payload.positions.map((p: any) => ({
            id: 'pos_' + p.ticket,
            ...p
          }));
          // Calculate daily PnL strictly from open positions profit + closed history PnL
          let openProfitSum = state.positions.reduce((acc, p) => acc + (p.pnl || 0), 0);
          let historyProfitSum = state.history.reduce((acc, h) => acc + (h.pnl || 0), 0);
          state.dailyPnl = openProfitSum + historyProfitSum;
        }
        saveState();
        broadcast({
          type: 'TICK_UPDATE',
          payload: { assets: state.assets, positions: state.positions, account: state.account, dailyPnl: state.dailyPnl }
        });
      } else if (data.action === 'OPEN_ORDER') {
        broadcast(data);
      }
    } catch (e) {
      console.error('WS message error:', e);
    }
  });
});

// Bot signal generation loop
setInterval(() => {
  if (!state.account.connected || !state.botRunning) return;

  // Strict daily PnL stop checks
  if (state.dailyPnl <= -state.config.dailyStopLoss) {
    state.botRunning = false;
    broadcast({ type: 'BOT_STOPPED', reason: 'DAILY_STOP_LOSS' });
    return;
  }
  if (state.dailyPnl >= state.config.profitTarget) {
    state.botRunning = false;
    broadcast({ type: 'BOT_STOPPED', reason: 'PROFIT_TARGET_REACHED' });
    return;
  }
  if (state.positions.length >= state.config.maxSimultaneousTrades) return;

  const activeAssets = state.assets.filter(a => a.enabled);
  for (const asset of activeAssets) {
    if (state.positions.some(p => p.symbol === asset.symbol)) continue;
    const buySig = asset.trend === 'BULLISH' && asset.aiScore >= 75 && asset.rsi < 68;
    const sellSig = asset.trend === 'BEARISH' && asset.aiScore >= 75 && asset.rsi > 32;
    if (buySig || sellSig) {
      const dir = buySig ? 'BUY' : 'SELL';
      const entry = buySig ? asset.ask : asset.bid;
      const pip = asset.symbol.includes('Volatility') ? 1.0 : 0.0001;
      const sl = buySig ? entry - state.config.stopLossPips * pip : entry + state.config.stopLossPips * pip;
      const tp = buySig ? entry + state.config.takeProfitPips * pip : entry - state.config.takeProfitPips * pip;
      
      const orderPayload = {
        action: 'OPEN_ORDER',
        payload: {
          symbol: asset.symbol,
          direction: dir,
          volume: state.config.volume,
          sl,
          tp
        }
      };

      broadcast(orderPayload);
      break;
    }
  }
}, 5000);

if (process.env.NODE_ENV !== 'production') {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa'
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Deriv MT5 Auto Trader server running on http://0.0.0.0:${PORT}`);
});
