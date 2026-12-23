"""
MT5 Auto Trader - FastAPI & MetaTrader 5 Backend Service
======================================================
Professional backend providing REST API and WebSocket for Deriv MT5 integration.
"""

import asyncio
import json
import logging
from typing import List, Dict, Any
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

try:
    import MetaTrader5 as mt5
except ImportError:
    mt5 = None

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("MT5Backend")

app = FastAPI(title="MT5 Auto Trader FastAPI Backend", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global state
class SystemState:
    def __init__(self):
        self.connected = False
        self.login = ""
        self.server = ""
        self.is_demo = True
        self.bot_running = False
        self.daily_pnl = 0.0
        self.config = {
            "entryAmount": 50,
            "profitTarget": 500,
            "dailyStopLoss": 150,
            "volume": 0.10,
            "stopLossPips": 350,
            "takeProfitPips": 700,
            "maxSimultaneousTrades": 3
        }
        self.assets = [
            {"symbol": "Volatility 75 Index", "desc": "Deriv Synthetic Volatility 75", "category": "Deriv Synthetics", "price": 642500.00, "bid": 642400.00, "ask": 642600.00, "enabled": True, "trend": "BULLISH", "rsi": 64.2, "support": 630000, "resistance": 655000, "liquidity": "HIGH", "aiScore": 89},
            {"symbol": "Volatility 100 Index", "desc": "Deriv Synthetic Volatility 100", "category": "Deriv Synthetics", "price": 3125.40, "bid": 3125.00, "ask": 3125.80, "enabled": True, "trend": "NEUTRAL", "rsi": 49.5, "support": 3080, "resistance": 3160, "liquidity": "HIGH", "aiScore": 60},
            {"symbol": "Boom 1000 Index", "desc": "Deriv Boom 1000 Index", "category": "Deriv Synthetics", "price": 11245.50, "bid": 11244.00, "ask": 11247.00, "enabled": False, "trend": "BULLISH", "rsi": 58.2, "support": 11000, "resistance": 11500, "liquidity": "HIGH", "aiScore": 75},
            {"symbol": "Crash 1000 Index", "desc": "Deriv Crash 1000 Index", "category": "Deriv Synthetics", "price": 8450.20, "bid": 8449.00, "ask": 8451.40, "enabled": False, "trend": "BEARISH", "rsi": 38.4, "support": 8300, "resistance": 8600, "liquidity": "HIGH", "aiScore": 72},
            {"symbol": "XAUUSD", "desc": "Ouro / Dólar Americano", "category": "Metals", "price": 2035.50, "bid": 2035.40, "ask": 2035.60, "enabled": True, "trend": "BULLISH", "rsi": 62.4, "support": 2022, "resistance": 2048, "liquidity": "HIGH", "aiScore": 87},
            {"symbol": "EURUSD", "desc": "Euro / Dólar Americano", "category": "Forex", "price": 1.0842, "bid": 1.0841, "ask": 1.0843, "enabled": True, "trend": "NEUTRAL", "rsi": 48.1, "support": 1.078, "resistance": 1.091, "liquidity": "HIGH", "aiScore": 54}
        ]
        self.positions = []
        self.history = []
        self.account_info = {"balance": 0.0, "equity": 0.0, "freeMargin": 0.0}

state = SystemState()

SYMBOL_MAP = {
    "Volatility 75 Index": "R_75",
    "Volatility 100 Index": "R_100",
    "Boom 1000 Index": "BOOM1000",
    "Crash 1000 Index": "CRASH1000",
    "XAUUSD": "XAUUSD",
    "EURUSD": "EURUSD",
    "GBPUSD": "GBPUSD",
    "USDJPY": "USDJPY"
}

class ConnectRequest(BaseModel):
    login: str
    password: str
    server: str
    isDemo: bool = True

class ConfigRequest(BaseModel):
    entryAmount: float
    profitTarget: float
    dailyStopLoss: float
    volume: float
    stopLossPips: int
    takeProfitPips: int
    maxSimultaneousTrades: int

class BotToggleRequest(BaseModel):
    running: bool

@app.get("/api/status")
def get_status():
    return {
        "success": True,
        "state": {
            "account": {
                "login": state.login,
                "connected": state.connected,
                "isDemo": state.is_demo,
                "server": state.server,
                **state.account_info
            },
            "config": state.config,
            "botRunning": state.bot_running,
            "dailyPnl": state.daily_pnl,
            "positions": state.positions,
            "history": state.history,
            "assets": state.assets
        }
    }

@app.post("/api/connect")
def connect_mt5(req: ConnectRequest):
    state.login = req.login
    state.server = req.server
    state.is_demo = req.isDemo

    if mt5:
        if not mt5.initialize():
            logger.error(f"mt5.initialize() failed: {mt5.last_error()}")
            raise HTTPException(status_code=400, detail=f"MT5 Initialize failed: {mt5.last_error()}")
        
        authorized = mt5.login(int(req.login), password=req.password, server=req.server)
        if not authorized:
            err = mt5.last_error()
            logger.error(f"mt5.login() failed: {err}")
            raise HTTPException(status_code=401, detail=f"MT5 Login failed: {err}")
        
        acc = mt5.account_info()
        if acc:
            state.account_info = {
                "balance": acc.balance,
                "equity": acc.equity,
                "freeMargin": acc.margin_free
            }
        state.connected = True
        logger.info(f"Successfully connected to MT5 account #{req.login} on {req.server}")
    else:
        # Simulation mode if MT5 package not installed (e.g. testing on non-windows)
        state.connected = True
        state.account_info = {
            "balance": 10000.0 if req.isDemo else 24459.99,
            "equity": 10000.0 if req.isDemo else 24459.99,
            "freeMargin": 10000.0 if req.isDemo else 24459.99
        }
        logger.warning("MetaTrader5 package not available. Running in simulation mode.")

    return {"success": True, "account": {"login": state.login, "connected": state.connected, **state.account_info}}

@app.post("/api/disconnect")
def disconnect_mt5():
    state.connected = False
    state.bot_running = False
    if mt5:
        mt5.shutdown()
    return {"success": True}

@app.post("/api/bot/toggle")
def toggle_bot(req: BotToggleRequest):
    if req.running and not state.connected:
        raise HTTPException(status_code=400, detail="Conecte ao MT5 primeiro.")
    state.bot_running = req.running
    return {"success": True, "botRunning": state.bot_running}

@app.post("/api/config")
def update_config(req: ConfigRequest):
    state.config = req.dict()
    return {"success": True, "config": state.config}

@app.post("/api/orders/close")
def close_position(data: dict):
    pos_id = data.get("id")
    for i, pos in enumerate(state.positions):
        if pos["id"] == pos_id:
            closed = state.positions.pop(i)
            closed["closePrice"] = closed["currentPrice"]
            closed["closeTime"] = "02:30:00"
            state.history.insert(0, closed)
            state.daily_pnl += closed["pnl"]
            state.account_info["equity"] = state.account_info["balance"] + state.daily_pnl

            if mt5 and state.connected:
                # Close via MT5 API if ticket exists
                ticket = int(closed.get("ticket", 0))
                if ticket > 0:
                    position = mt5.positions_get(ticket=ticket)
                    if position:
                        pos_obj = position[0]
                        symbol = pos_obj.symbol
                        volume = pos_obj.volume
                        order_type = mt5.ORDER_TYPE_SELL if pos_obj.type == mt5.POSITION_TYPE_BUY else mt5.ORDER_TYPE_BUY
                        tick = mt5.symbol_info_tick(symbol)
                        price = tick.bid if order_type == mt5.ORDER_TYPE_SELL else tick.ask
                        close_req = {
                            "action": mt5.TRADE_ACTION_DEAL,
                            "symbol": symbol,
                            "volume": volume,
                            "type": order_type,
                            "position": ticket,
                            "price": price,
                            "deviation": 20,
                            "magic": 234000,
                            "comment": "MT5 Auto Trader Close",
                            "type_time": mt5.ORDER_TIME_GTC,
                            "type_filling": mt5.ORDER_FILLING_IOC,
                        }
                        mt5.order_send(close_req)
            return {"success": True, "positions": state.positions}
    raise HTTPException(status_code=404, detail="Posição não encontrada.")

# WebSocket Connection Manager
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        for connection in self.active_connections:
            try:
                await connection.send_text(json.dumps(message))
            except Exception:
                pass

manager = ConnectionManager()

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            msg = json.loads(data)
            if msg.get("action") == "OPEN_ORDER" and mt5 and state.connected:
                ord_data = msg.get("payload", {})
                web_sym = ord_data.get("symbol")
                mt5_sym = SYMBOL_MAP.get(web_sym, web_sym)
                dir_type = ord_data.get("direction")
                vol = float(ord_data.get("volume", 0.1))
                sl = float(ord_data.get("sl", 0))
                tp = float(ord_data.get("tp", 0))

                mt5.symbol_select(mt5_sym, True)
                tick = mt5.symbol_info_tick(mt5_sym)
                if tick:
                    price = tick.ask if dir_type == "BUY" else tick.bid
                    request = {
                        "action": mt5.TRADE_ACTION_DEAL,
                        "symbol": mt5_sym,
                        "volume": vol,
                        "type": mt5.ORDER_TYPE_BUY if dir_type == "BUY" else mt5.ORDER_TYPE_SELL,
                        "price": price,
                        "sl": sl,
                        "tp": tp,
                        "deviation": 20,
                        "magic": 234000,
                        "comment": "MT5 Auto Trader AI",
                        "type_time": mt5.ORDER_TIME_GTC,
                        "type_filling": mt5.ORDER_FILLING_IOC,
                    }
                    res = mt5.order_send(request)
                    logger.info(f"MT5 order_send result: {res}")
    except WebSocketDisconnect:
        manager.disconnect(websocket)

# Background market ticker & execution loop
async def market_loop():
    while True:
        await asyncio.sleep(1.5)
        
        if mt5 and state.connected:
            acc = mt5.account_info()
            if acc:
                state.account_info["balance"] = acc.balance
                state.account_info["equity"] = acc.equity
                state.account_info["freeMargin"] = acc.margin_free
            
            # Fetch real positions from MT5
            positions = mt5.positions_get()
            if positions is not None:
                state.positions = []
                for p in positions:
                    web_sym = next((k for k, v in SYMBOL_MAP.items() if v == p.symbol), p.symbol)
                    state.positions.append({
                        "id": f"pos_{p.ticket}",
                        "ticket": str(p.ticket),
                        "symbol": web_sym,
                        "direction": "BUY" if p.type == mt5.POSITION_TYPE_BUY else "SELL",
                        "entryPrice": p.price_open,
                        "currentPrice": p.price_current,
                        "volume": p.volume,
                        "sl": p.sl,
                        "tp": p.tp,
                        "pnl": p.profit
                    })
        
        # Update asset ticks
        for asset in state.assets:
            vol = 0.0012 if "Volatility" in asset["symbol"] else 0.0002
            delta = (0.5 - 0.48) * asset["price"] * vol
            asset["price"] = max(0.0001, asset["price"] + delta)
            asset["bid"] = asset["price"] * 0.9999
            asset["ask"] = asset["price"] * 1.0001
            asset["rsi"] = min(95.0, max(5.0, asset["rsi"] + (0.5 - 0.5) * 1.5))
            asset["aiScore"] = min(99, max(20, round(70 + (0.5 - 0.5) * 20)))

        # Bot automated signals if running
        if state.connected and state.bot_running:
            if state.daily_pnl <= -state.config["dailyStopLoss"]:
                state.bot_running = False
                await manager.broadcast({"type": "BOT_STOPPED", "reason": "DAILY_STOP_LOSS"})
            elif state.daily_pnl >= state.config["profitTarget"]:
                state.bot_running = False
                await manager.broadcast({"type": "BOT_STOPPED", "reason": "PROFIT_TARGET_REACHED"})
            elif len(state.positions) < state.config["maxSimultaneousTrades"]:
                for asset in state.assets:
                    if not asset["enabled"]:
                        continue
                    if any(p["symbol"] == asset["symbol"] for p in state.positions):
                        continue
                    
                    buy_sig = asset["trend"] == "BULLISH" and asset["aiScore"] >= 75
                    if buy_sig:
                        dir_type = "BUY"
                        price = asset["ask"]
                        pip = 1.0 if "Volatility" in asset["symbol"] else 0.0001
                        sl = price - state.config["stopLossPips"] * pip
                        tp = price + state.config["takeProfitPips"] * pip
                        
                        if mt5 and state.connected:
                            mt5_sym = SYMBOL_MAP.get(asset["symbol"], asset["symbol"])
                            mt5.symbol_select(mt5_sym, True)
                            req = {
                                "action": mt5.TRADE_ACTION_DEAL,
                                "symbol": mt5_sym,
                                "volume": state.config["volume"],
                                "type": mt5.ORDER_TYPE_BUY,
                                "price": price,
                                "sl": sl,
                                "tp": tp,
                                "deviation": 30,
                                "magic": 234000,
                                "comment": "MT5 Auto Trader FastAPI",
                                "type_time": mt5.ORDER_TIME_GTC,
                                "type_filling": mt5.ORDER_FILLING_IOC,
                            }
                            res = mt5.order_send(req)
                            logger.info(f"Automated order send: {res}")
                        break

        await manager.broadcast({
            "type": "TICK_UPDATE",
            "payload": {
                "assets": state.assets,
                "positions": state.positions,
                "account": {"login": state.login, "connected": state.connected, **state.account_info},
                "dailyPnl": state.daily_pnl
            }
        })

@app.on_event("startup")
async def startup_event():
    asyncio.create_task(market_loop())

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
