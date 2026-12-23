//+------------------------------------------------------------------+
//| BrokerKillers_KunlikBias.mq5                                     |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. D1: вчера медвежья свеча, сегодня тень ушла под её минимум и цена вернулась → день вверх (и наоборот).
//  2. H1: свеча закрылась за серединой пути (EQ) от экстремума дня до вчерашнего максимума.
//  3. M15: серия против направления, касание свечи экстремума (POI) и закрытие от неё.
//     Стоп за экстремумом + 0.3 ATR, цель — вчерашний максимум (минимум), не меньше 1.5 стопа.
//  Один вход в каждую сторону за день.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Daily Bias: снята ликвидность вчерашнего дня, H1 прошла EQ, вход на M15 у POI, цель — максимум/минимум вчера."

#define BK_NAME  "Дневной Bias · M15"
#define BK_MAGIC 20262007
#define BK_TAG   "BK Bias"

#include "include/BkEA.mqh"
#include "include/core/Kb.mqh"

input group "Стратегия"
input double InpMaxShadowAtr = 1.0;   // Макс. тень за вчерашним уровнем, дневных ATR
input double InpMinRR        = 1.5;   // Мин. прибыль/риск
input double InpSlBufferAtr  = 0.3;   // Буфер стопа, ATR M15

datetime g_bar = 0;
int      g_pShadow, g_pRR;

bool BkStrategyInit()
  {
   g_pShadow = BkParam("shadow", "Макс. тень, дневных ATR", InpMaxShadowAtr);
   g_pRR     = BkParam("rr", "Мин. прибыль/риск", InpMinRR);
   BkNewBar(PERIOD_M15, g_bar);
   g_bkInfo = "Анализ на закрытии свечей M15";
   return true;
  }

void BkStrategyTick()
  {
   if(!BkNewBar(PERIOD_M15, g_bar)) return;
   BkBar m15[], h1[], d1[];
   if(BkLoad(PERIOD_M15, 200, m15) < 20 || BkLoad(PERIOD_H1, 60, h1) < 10 || BkLoadUtc(86400, 30, d1) < 2) return;
   KbConfig cfg;
   KbDefault(cfg);
   cfg.maxShadowAtr = BkP(g_pShadow);
   cfg.minRr = BkP(g_pRR);
   cfg.slBufferAtr = InpSlBufferAtr;
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   BkBar live[];                                  // вместе с текущей свечой: экстремум дня мог обновиться
   if(BkLoad(PERIOD_M15, 200, live, true) < 20) return;
   KbBias bias = KbFind(d1, live, h1, bid, BkNowUtc(), cfg);
   BkClearLevels();
   if(!bias.ok)
     {
      g_bkInfo = "Сегодня Bias ещё не сформирован";
      return;
     }
   BkHLine("sweep", bias.sweep, clrGray, "Вчерашний уровень (снят)");
   BkHLine("eq", bias.eq, clrGoldenrod, "EQ");
   BkHLine("str", bias.structure, clrLimeGreen, "Цель");
   if(bias.hasPoi) BkHLine("poi", bias.poiEdge, clrDodgerBlue, "POI");
   g_bkInfo = StringFormat("Bias: %s · %s", bias.dir > 0 ? "вверх" : "вниз", !bias.shadowOk ? "тень слишком глубокая" : (!bias.shadowDone ? "ждём EQ на H1" : (bias.exhausted ? "цель уже достигнута" : "ждём ретест POI")));
   if(BkPositions() > 0 || !BkFresh(m15[ArraySize(m15) - 1].t, 900, 120)) return;
   double price = SymbolInfoDouble(_Symbol, bias.dir > 0 ? SYMBOL_ASK : SYMBOL_BID);
   BkSetup s;
   KbDetect(bias, m15, price, cfg, s);
   if(!s.valid) return;
   string key = BkKey(s.dir > 0 ? "dayBuy" : "daySell");
   if(GlobalVariableCheck(key) && (long)GlobalVariableGet(key) == bias.dayStart) return;
   if(BkOpen(s)) GlobalVariableSet(key, (double)bias.dayStart);
  }
