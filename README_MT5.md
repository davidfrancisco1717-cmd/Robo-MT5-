# MT5 Auto Trader — Guia de Instalação e Execução (Deriv & MetaTrader 5)

Este documento descreve como configurar e executar o backend FastAPI em Python num ambiente Windows com MetaTrader 5 instalado para interagir diretamente com a interface web.

---

## Requisitos do Sistema
1. **Sistema Operativo**: Windows 10 ou 11 (necessário para a biblioteca oficial `MetaTrader5` da MetaQuotes).
2. **Python**: Versão 3.10 ou superior instalada no Windows (com `pip` adicionado ao PATH).
3. **MetaTrader 5**: Terminal da corretora Deriv (ou outra compatível) instalado e aberto.

---

## 1. Instalação do Backend Python
1. Coloque todos os ficheiros do projeto numa pasta no seu computador Windows.
2. Abra o terminal (CMD ou PowerShell) na pasta do projeto e instale as dependências:
   ```bash
   pip install -r requirements.txt
   ```

---

## 2. Como Iniciar o Backend
Pode iniciar o servidor FastAPI de duas formas:
- **Automaticamente**: Faça duplo clique no ficheiro `run_backend.bat`.
- **Manualmente via terminal**:
  ```bash
  python main.py
  ```
O servidor será iniciado em `http://localhost:8000`.

---

## 3. Conexão com a Deriv MT5
1. Abra o seu terminal **MetaTrader 5 (Deriv)** e faça login na sua conta (DEMO ou REAL).
2. Abra a interface web da plataforma.
3. No painel **Conexão MT5**, introduza:
   - **Login da Conta** (Número da conta MT5 da Deriv, ex: `10482910`)
   - **Palavra-passe** da conta MT5
   - **Servidor** (ex: `Deriv-Demo` ou `Deriv-Server`)
4. Clique em **CONECTAR DERIV**.
5. O backend validará a conexão via `mt5.initialize()` e `mt5.login()`, sincronizando o saldo, património e ativos em tempo real.

---

## 4. Teste de Execução DEMO
1. Certifique-se de que a opção **Conta DERIV DEMO** está selecionada.
2. Na aba **Ativos**, ative pelo menos um ativo (ex: `Volatility 75 Index` ou `EURUSD`).
3. No painel principal, clique em **▶ START BOT**.
4. Quando o motor identificar um sinal válido de entrada, a ordem será enviada via `mt5.order_send()`.
5. Verifique o terminal MetaTrader 5 no seu Windows para confirmar que a posição foi aberta com sucesso no separador **Negociação (Trade)**.
