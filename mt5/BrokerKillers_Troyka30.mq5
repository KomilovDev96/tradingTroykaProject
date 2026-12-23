//+------------------------------------------------------------------+
//| BrokerKillers_Troyka30.mq5                                       |
//+------------------------------------------------------------------+
//
// Правила (как на сайте, время Ташкента UTC+5):
//  1. Размах часовой свечи 12:00 три дня назад (с выходных — пятница).
//  2. В 08:00 фиксируется цена. Уровень 1 = цена ± размах, уровень 2 = уровень 1 ± треть ширины.
//  3. Коснулись уровня 2 — взводится вход: BUY от (сумма 3 минимумов M30) / 2.98, SELL от (3 максимума) / 3.
//  4. Стоп 40 пипсов, тейк-профит 40 пипсов.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Уровни от свечи 12:00 (Ташкент) три дня назад, вход от трёх экстремумов M30; стоп и цель 40 пипсов."

#define BK_NAME  "30мин Тройка"
#define BK_MAGIC 20262016
#define BK_TAG   "BK Troyka30"
#define BK_DEF_NEWS_BEFORE 0
#define BK_DEF_NEWS_AFTER  0

#include "include/BkEA.mqh"
#include "include/core/T30.mqh"

input group "Стратегия"
input double InpStopPips   = 40.0;   // Стоп-лосс, пипсов
input double InpTargetPips = 40.0;   // Тейк-профит, пипсов

datetime g_bar = 0;
int      g_pStopPips, g_pTargetPips;
T30Grid  g_grid;
T30Setup g_armed;
BkBar    g_h1[], g_m30[];

bool BkStrategyInit()
  {
   g_pStopPips   = BkParam("sl", "Стоп-лосс, пипсов", InpStopPips);
   g_pTargetPips = BkParam("tp", "Тейк-профит, пипсов", InpTargetPips);
   g_grid.ok = false;
   g_grid.day = 0;
   g_armed.ok = false;
   return true;
  }

void BkStrategyTick()
  {
   bool fresh = BkNewBar(PERIOD_M30, g_bar);
   if(fresh || ArraySize(g_h1) < 50 || ArraySize(g_m30) < 10)
     {
      BkLoad(PERIOD_H1, 320, g_h1, true);
      BkLoad(PERIOD_M30, 200, g_m30);
     }
   if(ArraySize(g_h1) < 50 || ArraySize(g_m30) < 10) return;
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double pip = BkPipSize();
   BkSetup s;
   double upper = g_grid.ok ? g_grid.upper2 : 0.0;
   T30Step(g_grid, g_armed, g_h1, g_m30, bid, BkNowUtc(), pip, BkPositions() == 0, s);
   if(g_grid.ok && g_grid.upper2 != upper)
     {
      BkClearLevels();
      BkHLine("u1", g_grid.upper1, clrIndianRed, "Уровень 1", STYLE_DOT);
      BkHLine("u2", g_grid.upper2, clrTomato, "Уровень 2");
      BkHLine("l1", g_grid.lower1, clrSeaGreen, "Уровень 1", STYLE_DOT);
      BkHLine("l2", g_grid.lower2, clrLimeGreen, "Уровень 2");
      if(g_armed.ok) BkHLine("in", g_armed.level, clrDodgerBlue, "Вход", STYLE_SOLID);
     }
   g_bkInfo = !g_grid.ok ? "Нет свечи 12:00 трёхдневной давности" : (g_armed.ok ? StringFormat("Взведён %s от %.2f", g_armed.dir > 0 ? "BUY" : "SELL", g_armed.level) : StringFormat("Ждём уровень 2: %.2f / %.2f", g_grid.upper2, g_grid.lower2));
   if(!s.valid) return;
   double price = SymbolInfoDouble(_Symbol, s.dir > 0 ? SYMBOL_ASK : SYMBOL_BID);
   s.sl = price - s.dir * BkP(g_pStopPips) * pip;
   s.tp = price + s.dir * BkP(g_pTargetPips) * pip;
   BkOpen(s);
  }
