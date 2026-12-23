//+------------------------------------------------------------------+
//| BrokerKillers_MonthMid.mq5                                       |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. После 15-го числа по часовым свечам с 1-го по 15-е строятся 4 уровня: середина, четверть,
//     верхний и нижний уровни спроса (цена 15-го ± размах). Они действуют до конца месяца.
//  2. Три свечи H1 одного цвета у уровня (±3 пункта) — вход.
//  3. Стоп за первой свечой тройки. +10 пунктов — безубыток, +20 — стоп +10 и так далее.
//     Цель — уровень спроса по направлению. Позиций может быть несколько.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Уровни по первым 15 дням месяца; три свечи H1 у уровня — вход, стоп за первой свечой, трейлинг по 10 пунктов."

#define BK_NAME  "Месячная середина · H1"
#define BK_MAGIC 20262010
#define BK_TAG   "BK Month"

#define BK_DEF_MAXPOS 10
#include "include/BkEA.mqh"
#include "include/core/Mm.mqh"

input group "Стратегия"
input int    InpAnalysisDay = 15;     // День анализа месяца
input double InpTrailStep   = 10.0;   // Шаг трейлинга, пунктов

datetime g_bar = 0;
int      g_pDay, g_pStep;
long     g_lastClosed = 0;
MmStreak g_streak;

bool BkStrategyInit()
  {
   g_pDay  = BkParam("day", "День анализа месяца", InpAnalysisDay);
   g_pStep = BkParam("step", "Шаг трейлинга, пунктов", InpTrailStep);
   g_streak.count = 0;
   g_streak.dir = 0;
   BkNewBar(PERIOD_H1, g_bar);
   BkBar h1[];
   if(BkLoad(PERIOD_H1, 1, h1) == 1) g_lastClosed = h1[0].t;
   return true;
  }

void Read(const BkBar &h1[])
  {
   MqlDateTime d;
   TimeToStruct((datetime)BkNowUtc(), d);
   d.day = 1;
   d.hour = 0;
   d.min = 0;
   d.sec = 0;
   long monthStart = (long)StructToTime(d);
   long analysisEnd = monthStart + (long)BkP(g_pDay) * 86400;
   MmLevels v = MmFindLevels(h1, monthStart, analysisEnd, BkNowUtc());
   BkClearLevels();
   if(v.ok)
     {
      BkHLine("up", v.upper, clrTomato, "Верхний спрос");
      BkHLine("half", v.half, clrGoldenrod, "Середина");
      BkHLine("quarter", v.quarter, clrDodgerBlue, "Четверть");
      BkHLine("down", v.lower, clrLimeGreen, "Нижний спрос");
     }
   g_bkInfo = v.ok ? "Уровни месяца построены" : "Уровни появятся после дня анализа";
   for(int i = 0; i < ArraySize(h1); i++)
     {
      if(h1[i].t <= g_lastClosed) continue;
      g_lastClosed = h1[i].t;
      if(!MmCandle(g_streak, h1[i]) || !v.ok || !BkFresh(h1[i].t, 3600, MM_FRESH_SEC)) continue;
      double price = SymbolInfoDouble(_Symbol, g_streak.dir > 0 ? SYMBOL_ASK : SYMBOL_BID);
      BkSetup s;
      MmEntry(g_streak, v, price, g_bkUnit, s);
      if(!s.valid) continue;
      s.a = BkP(g_pStep) * g_bkUnit;
      s.b = s.a;
      BkOpen(s);
     }
  }

void BkStrategyTick()
  {
   static bool drawn = false;
   bool fresh = BkNewBar(PERIOD_H1, g_bar);
   if(!fresh && drawn) return;
   BkBar h1[];
   if(BkLoad(PERIOD_H1, 800, h1) < MM_MIN_CANDLES) return;
   drawn = true;
   Read(h1);
  }
