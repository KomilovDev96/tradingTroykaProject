//+------------------------------------------------------------------+
//| BrokerKillers_BankSweep.mq5                                      |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. Свинг — вершина/впадина по 7 свечей с каждой стороны.
//  2. Тень выходит за свинг, а свеча закрывается обратно (ложный пробой).
//  3. Импульсная свеча в обратную сторону (не позже 3 свечей) — вход на её закрытии.
//  4. Стоп 1.5 × ATR(14). TP1 (1:1) — стоп на вход, TP2 (1:2) — стоп на TP1, TP3 (1:3) — закрытие.
//     Дважды подряд в одну сторону не входит.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Снятие ликвидности и импульсная свеча на M15; стоп 1.5 ATR, цели 1:1, 1:2, 1:3."

#define BK_NAME  "Банковская манипуляция · M15"
#define BK_MAGIC 20262011
#define BK_TAG   "BK BankSweep"

#include "include/BkEA.mqh"
#include "include/core/Bs.mqh"

input group "Стратегия"
input double InpAtrMult = 1.5;   // Стоп, в ATR(14)

datetime g_bar = 0;
int      g_pAtr;

bool BkStrategyInit()
  {
   g_pAtr = BkParam("atr", "Стоп, в ATR", InpAtrMult);
   BkNewBar(PERIOD_M15, g_bar);
   g_bkInfo = "Ждём снятие ликвидности и импульс";
   return true;
  }

void BkStrategyTick()
  {
   if(!BkNewBar(PERIOD_M15, g_bar) || BkPositions() > 0) return;
   BkBar m15[];
   if(BkLoad(PERIOD_M15, 500, m15) < 20 || !BkFresh(m15[ArraySize(m15) - 1].t, 900, 120)) return;
   BsLast last;
   last.time = GlobalVariableCheck(BkKey("sigTime")) ? (long)GlobalVariableGet(BkKey("sigTime")) : 0;
   last.dir = GlobalVariableCheck(BkKey("sigDir")) ? (int)GlobalVariableGet(BkKey("sigDir")) : 0;
   BkSetup s;
   BsDetect(m15, last, s);
   if(!s.valid) return;
   GlobalVariableSet(BkKey("sigTime"), (double)s.signalTime);   // сигнал использован, даже если не вошли
   GlobalVariableSet(BkKey("sigDir"), s.dir);
   double k = BkP(g_pAtr) / BS_ATR_MULT;
   s.a *= k;
   s.b *= k;
   s.c *= k;
   BsPrice(s, SymbolInfoDouble(_Symbol, s.dir > 0 ? SYMBOL_ASK : SYMBOL_BID));
   BkOpen(s);
  }
