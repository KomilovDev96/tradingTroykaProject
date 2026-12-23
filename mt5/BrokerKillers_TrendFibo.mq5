//+------------------------------------------------------------------+
//| BrokerKillers_TrendFibo.mq5                                      |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  тренд и главные линии — на H4, зоны и Фибоначчи — на M30, свеча-сигнал — на M5, M30 или H4.
//  Четыре входа: РЕТЕСТ пробитой линии, ФИБО 0.5–0.618, ПРОБОЙ линии у зоны, ОТБОЙ от линии.
//  Стоп за свечой сигнала (или за началом движения), цель — следующая зона, не меньше 1.5 стопа.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Тренд H4 и линии тренда, зоны и Фибоначчи M30, вход по свече M5/M30/H4: Фибо, пробой, ретест, отбой."

#define BK_NAME  "Тренд + Фибо"
#define BK_MAGIC 20262006
#define BK_TAG   "BK TrendFibo"

#include "include/BkEA.mqh"
#include "include/core/TrendFibo.mqh"

input group "Стратегия"
input bool   InpStopFibo1 = false;   // Стоп за началом движения (иначе за свечой)
input double InpFillRR    = 1.2;     // Мин. прибыль/риск в момент входа
input bool   InpRetest    = true;    // Вход «Ретест»
input bool   InpFibo      = true;    // Вход «Фибо»
input bool   InpProboy    = true;    // Вход «Пробой»
input bool   InpOtboy     = true;    // Вход «Отбой»

datetime g_bar5 = 0, g_bar30 = 0;
int      g_pStop, g_pRR;
string   g_lastKey = "";
long     g_lastTime = 0;

bool BkStrategyInit()
  {
   g_pStop = BkParam("fibo1", "Стоп за движением (0/1)", InpStopFibo1 ? 1 : 0);
   g_pRR   = BkParam("rr", "Мин. прибыль/риск", InpFillRR);
   BkNewBar(PERIOD_M5, g_bar5);
   BkNewBar(PERIOD_M30, g_bar30);
   g_bkInfo = "Анализ на закрытии свечей M5";
   return true;
  }

void BkStrategyTick()
  {
   bool new5 = BkNewBar(PERIOD_M5, g_bar5), new30 = BkNewBar(PERIOD_M30, g_bar30);
   if(!new5 && !new30) return;
   BkBar m5[], m30[], h4[];
   if(BkLoad(PERIOD_M5, 100, m5) < 20 || BkLoad(PERIOD_M30, 500, m30) < 40 || BkLoadUtc(14400, 200, h4) < 20) return;

   TfCtx x;
   x.price = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   x.now = BkNowUtc();
   x.stopFibo1 = BkP(g_pStop) > 0.5;
   x.freshM5 = new5 && BkFresh(m5[ArraySize(m5) - 1].t, 300, 90);
   x.freshM30 = new30 && BkFresh(m30[ArraySize(m30) - 1].t, 1800, 120);
   x.freshH4 = BkFresh(h4[ArraySize(h4) - 1].t, 14400, 120);
   x.noRetest = !InpRetest;
   x.noFibo = !InpFibo;
   x.noProboy = !InpProboy;
   x.noOtboy = !InpOtboy;
   BkZone zones[];
   TfLine lines[];
   TfFound f = TfDetect(m5, m30, h4, x, zones, lines);

   BkClearLevels();
   for(int i = 0; i < ArraySize(zones); i++)
      BkBox("z" + IntegerToString(i), zones[i].since, zones[i].top, zones[i].bottom, zones[i].top < x.price ? C'26,70,52' : C'86,36,44', "Зона M30");
   g_bkInfo = StringFormat("Направление: %s · зон %d · линий %d", x.dir > 0 ? "вверх" : (x.dir < 0 ? "вниз" : "нет"), ArraySize(zones), ArraySize(lines));

   if(!f.ok || BkPositions() > 0) return;
   string key = IntegerToString(f.kind) + ":" + IntegerToString(f.dir);
   if(key == g_lastKey && x.now - g_lastTime < 1800) return;
   double price = SymbolInfoDouble(_Symbol, f.dir > 0 ? SYMBOL_ASK : SYMBOL_BID);
   double risk = f.dir * (price - f.sl), reward = f.dir * (f.tp - price);
   if(risk <= 0 || reward / risk < BkP(g_pRR)) return;
   BkSetup s;
   BkNoSetup(s);
   s.valid = true;
   s.dir = f.dir;
   s.sl = f.sl;
   s.tp = f.tp;
   if(BkOpen(s))
     {
      g_lastKey = key;
      g_lastTime = x.now;
     }
  }
