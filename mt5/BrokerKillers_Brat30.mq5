//+------------------------------------------------------------------+
//| BrokerKillers_Brat30.mq5                                         |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. Центр — закрытие на границе получаса. Шаг = ATR(14) H1. Диапазон ±шаг делится на 4 части.
//  2. BUY: свеча M15 прошла уровень ниже центра и закрылась выше с разворотной фигурой. SELL зеркально.
//  3. Цель — центр. Стоп за границей диапазона на 0.15 шага. Цель не меньше стопа.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Сетка уровней вокруг цены, перестраивается каждые 30 минут; вход по развороту свечи M15 у уровня."

#define BK_NAME  "Brat-30min · сетка"
#define BK_MAGIC 20262015
#define BK_TAG   "BK Brat30"

#include "include/BkEA.mqh"
#include "include/core/Brat.mqh"

input group "Стратегия"
input double InpStepMult  = 1.0;    // Шаг сетки, в ATR H1
input int    InpDivisions = 4;      // Делений диапазона
input double InpSlMult    = 0.15;   // Стоп за границей, доля шага (0.35 = широкий)
input double InpMinRR     = 1.0;    // Мин. прибыль/риск
input bool   InpTpNext    = false;  // Цель — следующий уровень (иначе центр)

datetime g_bar = 0;
int      g_pMult, g_pDiv, g_pSl, g_pRR;
BgGrid   g_grid;
BkBar    g_m15[];

bool BkStrategyInit()
  {
   g_pMult = BkParam("mult", "Шаг сетки, в ATR", InpStepMult);
   g_pDiv  = BkParam("div", "Делений диапазона", InpDivisions);
   g_pSl   = BkParam("sl", "Стоп, доля шага", InpSlMult);
   g_pRR   = BkParam("rr", "Мин. прибыль/риск", InpMinRR);
   g_grid.ok = false;
   g_grid.builtAt = 0;
   BkNewBar(PERIOD_M15, g_bar);
   return true;
  }

void BkStrategyTick()
  {
   bool fresh = BkNewBar(PERIOD_M15, g_bar);
   if(fresh || ArraySize(g_m15) == 0) BkLoad(PERIOD_M15, 200, g_m15);
   if(ArraySize(g_m15) < 3) return;
   BgConfig cfg;
   BgDefault(cfg);
   cfg.stepMult = BkP(g_pMult);
   cfg.divisions = (int)MathMax(1, BkP(g_pDiv));
   cfg.slMult = BkP(g_pSl);
   cfg.minRr = BkP(g_pRR);
   cfg.tpNext = InpTpNext;
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   long built = g_grid.builtAt;
   BgUpdate(g_grid, g_m15, bid, BkNowUtc(), cfg);
   if(!g_grid.ok)
     {
      g_bkInfo = "Мало истории для ATR H1";
      return;
     }
   if(built != g_grid.builtAt)
     {
      BkClearLevels();
      for(int k = 0; k < BgLevels(cfg); k++)
        {
         double level = BgLevel(g_grid, cfg, k);
         BkHLine("g" + IntegerToString(k), level, level < g_grid.center ? clrSeaGreen : clrIndianRed, "Сетка", STYLE_DOT);
        }
      BkHLine("c", g_grid.center, clrGoldenrod, "Центр", STYLE_SOLID);
      g_bkInfo = StringFormat("Центр %.2f · шаг %.2f", g_grid.center, g_grid.step);
     }
   if(!fresh || BkPositions() > 0 || !BkFresh(g_m15[ArraySize(g_m15) - 1].t, 900, 120)) return;
   for(int d = 0; d < 2; d++)
     {
      double price = SymbolInfoDouble(_Symbol, d == 0 ? SYMBOL_ASK : SYMBOL_BID);
      BkSetup s;
      BgDetect(g_m15, g_grid, price, cfg, s);
      if(s.valid && s.dir == (d == 0 ? 1 : -1))
        {
         BkOpen(s);
         return;
        }
     }
  }
