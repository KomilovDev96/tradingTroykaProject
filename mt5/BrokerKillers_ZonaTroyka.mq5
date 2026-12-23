//+------------------------------------------------------------------+
//| BrokerKillers_ZonaTroyka.mq5                                     |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. Зоны и тренд — по 4-часовым свечам (вершины/впадины по 20 свечей, ширина 0.5 ATR).
//  2. Тройка на M5 или H1 по тренду, начавшаяся в зоне.
//  3. Стоп за первой свечой тройки на 1 пункт. Тейк-профита нет: шаг = дневной ход / 3,
//     на шаге 1 стоп на вход, на шаге 2 — на шаг 1 и так далее.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Тройка на M5 и H1 только в зонах 4-часового графика и по его тренду; стоп ведётся шагами."

#define BK_NAME  "Зона + Тройка"
#define BK_MAGIC 20262013
#define BK_TAG   "BK ZonaTroyka"

#define BK_DEF_MAXPOS 10
#include "include/BkEA.mqh"
#include "include/core/Zt.mqh"

input group "Стратегия"
input bool   InpUseM5    = true;   // Тройка на M5
input bool   InpUseH1    = true;   // Тройка на H1
input double InpStepPart = 3.0;    // Шаг стопа = дневной ход / это число

datetime g_bar5 = 0, g_bar60 = 0;
int      g_pPart;

bool BkStrategyInit()
  {
   g_pPart = BkParam("part", "Шаг = дневной ход /", InpStepPart);
   BkNewBar(PERIOD_M5, g_bar5);
   BkNewBar(PERIOD_H1, g_bar60);
   g_bkInfo = "Зоны строятся по H4";
   return true;
  }

void Check(const ENUM_TIMEFRAMES tf, const int seconds, const ZtStructure &st, const ZtZone &zones[], const double h4Close)
  {
   BkBar a[];
   if(BkLoad(tf, 12, a) < 3 || !BkFresh(a[ArraySize(a) - 1].t, seconds, 120)) return;
   double part = MathMax(0.1, BkP(g_pPart));
   double speed = BkDailySpeed(8);
   int dir = BkColour(a[ArraySize(a) - 1]);
   BkSetup s;
   ZtDetect(a, st, zones, h4Close, SymbolInfoDouble(_Symbol, dir > 0 ? SYMBOL_ASK : SYMBOL_BID), speed, g_bkUnit, s);
   if(!s.valid) return;
   s.a = speed / part;
   s.b = s.a;
   BkOpen(s);
  }

void BkStrategyTick()
  {
   bool new5 = BkNewBar(PERIOD_M5, g_bar5), new60 = BkNewBar(PERIOD_H1, g_bar60);
   if(!new5 && !new60) return;
   BkBar h4[];
   int n = BkLoadUtc(14400, 620, h4);
   if(n < ZT_PIVOT * 2 + 2)
     {
      g_bkInfo = "Мало истории H4: прокрутите график H1 назад";
      return;
     }
   ZtZone zones[];
   ZtStructure st = ZtBuild(h4, zones);
   BkClearLevels();
   for(int i = 0; i < ArraySize(zones); i++)
      BkBox("z" + IntegerToString(i), zones[i].t, zones[i].top, zones[i].bottom, C'52,58,90', "Зона H4");
   g_bkInfo = StringFormat("Тренд H4: %s · зон %d", st.trend > 0 ? "вверх" : (st.trend < 0 ? "вниз" : "нет"), ArraySize(zones));
   if(new60 && InpUseH1) Check(PERIOD_H1, 3600, st, zones, h4[n - 1].c);
   if(new5 && InpUseM5) Check(PERIOD_M5, 300, st, zones, h4[n - 1].c);
  }
