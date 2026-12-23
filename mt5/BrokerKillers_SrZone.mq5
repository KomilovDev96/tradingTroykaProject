//+------------------------------------------------------------------+
//| BrokerKillers_SrZone.mq5                                         |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. Зоны: вершины и впадины 120 часовых свечей, объединённые в прямоугольники (минимум 2 касания).
//  2. Вход: цена пришла в зону и на M15 закрылась разворотная фигура (молот, поглощение, звезда),
//     либо пробитая линия тренда протестирована с обратной стороны и там фигура.
//  3. Стоп за зоной + 0.3 ATR. Цель — ближняя граница следующей зоны, не меньше 2 стопов.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Зоны поддержки и сопротивления H1 + свечная фигура на M15 или ретест линии тренда; цель не меньше 2 стопов."

#define BK_NAME  "Классические зоны · M15"
#define BK_MAGIC 20262004
#define BK_TAG   "BK Zones"

#include "include/BkEA.mqh"
#include "include/core/Sr.mqh"

input group "Стратегия"
input double InpFillRR = 1.6;   // Мин. прибыль/риск в момент входа

datetime g_bar = 0;
int      g_pRR;

bool BkStrategyInit()
  {
   g_pRR = BkParam("rr", "Мин. прибыль/риск", InpFillRR);
   BkNewBar(PERIOD_M15, g_bar);
   g_bkInfo = "Фигуры проверяются на закрытии M15";
   return true;
  }

void DrawZonesNow(const BkBar &m15[])
  {
   BkBar h1[];
   SrToH1(m15, h1);
   SrZone zones[];
   SrFindZones(h1, ArraySize(h1), zones);
   BkClearLevels();
   double price = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   for(int i = 0; i < ArraySize(zones); i++)
      BkBox("z" + IntegerToString(i), zones[i].since, zones[i].top, zones[i].bottom, zones[i].top < price ? C'26,70,52' : C'86,36,44', "Зона, касаний " + IntegerToString(zones[i].touches));
   g_bkInfo = StringFormat("Зон на графике: %d", ArraySize(zones));
  }

void BkStrategyTick()
  {
   if(!BkNewBar(PERIOD_M15, g_bar)) return;
   BkBar m15[];
   if(BkLoad(PERIOD_M15, 600, m15) < 40) return;
   DrawZonesNow(m15);
   if(BkPositions() > 0 || !BkFresh(m15[ArraySize(m15) - 1].t, 900, 120)) return;
   BkSetup s;
   SrDetect(m15, s);
   if(!s.valid) return;
   double price = SymbolInfoDouble(_Symbol, s.dir > 0 ? SYMBOL_ASK : SYMBOL_BID);
   double risk = s.dir * (price - s.sl), reward = s.dir * (s.tp - price);
   if(risk > 0 && reward / risk >= BkP(g_pRR)) BkOpen(s);
  }
