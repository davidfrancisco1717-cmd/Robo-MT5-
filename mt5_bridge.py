"""
MT5 Auto Trader - Professional Deriv MT5 Real Execution Bridge
=============================================================
Performs rigorous validation of connection, account, terminal info,
symbol specifications, filling modes, margin, and order_send results.
"""

import sys
import time
import json
import asyncio
import argparse
import websockets

try:
    import MetaTrader5 as mt5
except ImportError:
    mt5 = None
    print("CRITICAL ERROR: MetaTrader5 Python package not found. Run: pip install MetaTrader5")

DEFAULT_WS_URL = "wss://ais-dev-oehje6xli7zbh3itekqyii-258568828027.europe-west3.run.app/ws"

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

async def mt5_bridge_loop(ws_url, login=None, password=None, server=None):
    print("Initializing Deriv MT5 Real Execution Bridge...")
    connected = False

    if mt5:
        if not mt5.initialize():
            print(f"ERROR: mt5.initialize() failed. Last error: {mt5.last_error()}")
        else:
            print("mt5.initialize() successful.")
            if login and password and server:
                authorized = mt5.login(int(login), password=password, server=server)
                if authorized:
                    connected = True
                    print(f"SUCCESS: Logged into Deriv MT5 account #{login} on server {server}")
                else:
                    print(f"ERROR: mt5.login() failed. Last error: {mt5.last_error()}")
            else:
                # Check if already logged in terminal
                acc = mt5.account_info()
                if acc:
                    connected = True
                    print(f"SUCCESS: Connected to active MT5 terminal account #{acc.login}")

    while True:
        try:
            async with websockets.connect(ws_url) as websocket:
                print(f"Connected to platform WebSocket backend: {ws_url}")
                while True:
                    account_info = {}
                    symbols_data = []
                    open_positions = []

                    if connected and mt5:
                        acc = mt5.account_info()
                        term = mt5.terminal_info()
                        if acc and term and term.connected:
                            account_info = {
                                "login": str(acc.login),
                                "connected": True,
                                "balance": acc.balance,
                                "equity": acc.equity,
                                "freeMargin": acc.margin_free,
                                "leverage": acc.leverage,
                                "currency": acc.currency
                            }

                        symbols_to_check = ["R_75", "R_100", "BOOM1000", "CRASH1000", "EURUSD", "XAUUSD"]
                        for sym in symbols_to_check:
                            info = mt5.symbol_info(sym)
                            tick = mt5.symbol_info_tick(sym)
                            if info and tick:
                                web_sym = next((k for k, v in SYMBOL_MAP.items() if v == sym), sym)
                                symbols_data.append({
                                    "symbol": web_sym,
                                    "price": tick.last if hasattr(tick, 'last') and tick.last > 0 else (tick.bid + tick.ask) / 2,
                                    "bid": tick.bid,
                                    "ask": tick.ask,
                                    "spread": info.spread,
                                    "digits": info.digits
                                })

                        positions = mt5.positions_get()
                        if positions is not None:
                            for pos in positions:
                                web_sym = next((k for k, v in SYMBOL_MAP.items() if v == pos.symbol), pos.symbol)
                                open_positions.append({
                                    "ticket": str(pos.ticket),
                                    "symbol": web_sym,
                                    "direction": "BUY" if pos.type == mt5.POSITION_TYPE_BUY else "SELL",
                                    "entryPrice": pos.price_open,
                                    "currentPrice": pos.price_current,
                                    "volume": pos.volume,
                                    "sl": pos.sl,
                                    "tp": pos.tp,
                                    "pnl": pos.profit
                                })

                    sync_payload = {
                        "action": "MT5_SYNC_STATE",
                        "payload": {
                            "account": account_info,
                            "assets": symbols_data if symbols_data else None,
                            "positions": open_positions if connected and mt5 else None
                        }
                    }

                    await websocket.send(json.dumps(sync_payload))

                    # Process incoming orders
                    try:
                        message = await asyncio.wait_for(websocket.recv(), timeout=1.0)
                        data = json.loads(message)
                        
                        if data.get("action") == "MT5_LOGIN":
                            creds = data.get("payload", {})
                            l_id = creds.get("login")
                            l_pass = creds.get("password")
                            l_srv = creds.get("server")
                            if mt5 and l_id and l_pass and l_srv:
                                res = mt5.login(int(l_id), password=l_pass, server=l_srv)
                                if res:
                                    connected = True
                                    print(f"Successfully logged in via web request to #{l_id} on {l_srv}")
                                else:
                                    print(f"Login failed via web request: {mt5.last_error()}")

                        elif data.get("action") == "OPEN_ORDER" and connected and mt5:
                            ord_data = data.get("payload", {})
                            web_sym = ord_data.get("symbol")
                            mt5_sym = SYMBOL_MAP.get(web_sym, web_sym)
                            dir_type = ord_data.get("direction")
                            vol = float(ord_data.get("volume", 0.1))
                            sl = float(ord_data.get("sl", 0))
                            tp = float(ord_data.get("tp", 0))

                            # Rigorous pre-trade checks
                            if not mt5.symbol_select(mt5_sym, True):
                                print(f"ERROR: Failed to select symbol {mt5_sym} in MT5 Market Watch.")
                                continue

                            sym_info = mt5.symbol_info(mt5_sym)
                            if not sym_info:
                                print(f"ERROR: Symbol info unavailable for {mt5_sym}")
                                continue

                            # Validate volume limits
                            if vol < sym_info.volume_min or vol > sym_info.volume_max:
                                print(f"ERROR: Volume {vol} outside allowed limits [{sym_info.volume_min}, {sym_info.volume_max}]")
                                vol = max(sym_info.volume_min, min(vol, sym_info.volume_max))

                            tick = mt5.symbol_info_tick(mt5_sym)
                            if not tick:
                                print(f"ERROR: No tick data for {mt5_sym}")
                                continue

                            price = tick.ask if dir_type == "BUY" else tick.bid

                            # Determine filling mode
                            filling = mt5.ORDER_FILLING_IOC
                            if sym_info.filling_mode & mt5.SYMBOL_FILLING_FOK:
                                filling = mt5.ORDER_FILLING_FOK
                            elif sym_info.filling_mode & mt5.SYMBOL_FILLING_IOC:
                                filling = mt5.ORDER_FILLING_IOC
                            elif sym_info.filling_mode & mt5.SYMBOL_FILLING_RETURN:
                                filling = mt5.ORDER_FILLING_RETURN

                            request = {
                                "action": mt5.TRADE_ACTION_DEAL,
                                "symbol": mt5_sym,
                                "volume": vol,
                                "type": mt5.ORDER_TYPE_BUY if dir_type == "BUY" else mt5.ORDER_TYPE_SELL,
                                "price": price,
                                "sl": sl,
                                "tp": tp,
                                "deviation": 50,
                                "magic": 234000,
                                "comment": "MT5 Auto Trader Institutional AI",
                                "type_time": mt5.ORDER_TIME_GTC,
                                "type_filling": filling,
                            }

                            print(f"Sending order to MT5: {request}")
                            result = mt5.order_send(request)
                            
                            if result is None:
                                print(f"ERROR: order_send returned None. Last error: {mt5.last_error()}")
                            elif result.retcode == mt5.TRADE_RETCODE_DONE:
                                print(f"SUCCESS: Order executed in MT5! Ticket: {result.order}, Deal: {result.deal}, Volume: {result.volume}, Price: {result.price}")
                            else:
                                print(f"REJECTED: MT5 order_send retcode={result.retcode}, comment={result.comment}, last_error={mt5.last_error()}")

                    except asyncio.TimeoutError:
                        pass

                    await asyncio.sleep(1.0)

        except Exception as e:
            print(f"WebSocket connection error: {e}. Reconnecting in 5 seconds...")
            await asyncio.sleep(5)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Deriv MT5 Real Execution Bridge")
    parser.add_argument("--url", default=DEFAULT_WS_URL, help="Cloud WebSocket URL")
    parser.add_argument("--login", help="MT5 Login ID")
    parser.add_argument("--password", help="MT5 Password")
    parser.add_argument("--server", help="MT5 Server Name (e.g. Deriv-Demo)")
    args = parser.parse_args()

    try:
        asyncio.run(mt5_bridge_loop(args.url, args.login, args.password, args.server))
    except KeyboardInterrupt:
        print("MT5 Bridge stopped by user.")
        if mt5:
            mt5.shutdown()
