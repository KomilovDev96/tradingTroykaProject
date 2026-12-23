//+------------------------------------------------------------------+
//| BrokerKillers_TrFibo.mq5                                         |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. Линия через два снижающихся максимума (растущих минимума), свинги по 7 свечей.
//  2. Закрытие за линией — вход. Стоп — экстремум последнего движения (Фибо 0).
//  3. TP1 (1.618) — стоп на вход, TP2 (2.618) — стоп на TP1, TP3 (4.236) — закрытие.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Пробой линии тренда на M15; стоп на Фибо 0, цели 1.618, 2.618, 4.236."

#define BK_NAME  "TR Trend Fibo · M15"
#define BK_MAGIC 20262012
#define BK_TAG   "BK TrFibo"

#include "include/BkEA.mqh"
#include "include/core/TrFibo.mqh"

datetime g_bar = 0;

bool BkStrategyInit()
  {
   BkNewBar(PERIOD_M15, g_bar);
   g_bkInfo = "Ждём пробой линии тренда";
   return true;
  }

void BkStrategyTick()
  {
   if(!BkNewBar(PERIOD_M15, g_bar) || BkPositions() > 0) return;
   BkBar m15[];
   if(BkLoad(PERIOD_M15, 500, m15) < TRF_MIN_CANDLES || !BkFresh(m15[ArraySize(m15) - 1].t, 900, 120)) return;
   TrfSignal t = TrfDetect(m15);
   if(!t.ok) return;
   if(GlobalVariableCheck(BkKey("sigTime")) && (long)GlobalVariableGet(BkKey("sigTime")) == t.time) return;
   GlobalVariableSet(BkKey("sigTime"), (double)t.time);
   BkSetup s;
   TrfBuild(t, SymbolInfoDouble(_Symbol, t.dir > 0 ? SYMBOL_ASK : SYMBOL_BID), s);
   if(s.valid) BkOpen(s);
  }
