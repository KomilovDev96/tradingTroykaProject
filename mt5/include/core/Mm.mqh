//+------------------------------------------------------------------+
//| «Месячная середина» (monthMid.ts)                                  |
//+------------------------------------------------------------------+
#ifndef BK_CORE_MM
#define BK_CORE_MM

#include "Common.mqh"

#define MM_TOLERANCE    3.0
#define MM_TRAIL_STEP   10.0
#define MM_SEPARATION   86400
#define MM_FRESH_SEC    600
#define MM_MIN_CANDLES  48
#define MM_MIN_RISK     1.0

struct MmLevels
  {
   bool   ok;
   double half;
   double quarter;
   double upper;
   double lower;
  };

struct MmStreak
  {
   int    dir;
   int    count;
   long   startTime;
   double firstLow;
   double firstHigh;
   double low;
   double high;
  };

//--- уровни месяца по часовым свечам [monthStart, analysisEnd)
MmLevels MmFindLevels(const BkBar &h1[], const long monthStart, const long analysisEnd, const long now)
  {
   MmLevels r;
   r.ok = false;
   if(now < analysisEnd) return r;
   int first = -1;
   int last = -1;
   for(int i = 0; i < ArraySize(h1); i++)
     {
      if(h1[i].t < monthStart || h1[i].t >= analysisEnd) continue;
      if(first < 0) first = i;
      last = i;
     }
   if(first < 0 || last - first + 1 < MM_MIN_CANDLES || h1[first].t - monthStart > 3 * 86400) return r;
   int top = first;
   int bottom = first;
   for(int i = first; i <= last; i++)
     {
      if(h1[i].h > h1[top].h) top = i;
      if(h1[i].l < h1[bottom].l) bottom = i;
     }
   int next = -1;
   int low2 = -1;
   for(int i = first; i <= last; i++)
     {
      if(MathAbs(h1[i].t - h1[top].t) >= MM_SEPARATION && (next < 0 || h1[i].h > h1[next].h)) next = i;
      if(MathAbs(h1[i].t - h1[bottom].t) >= MM_SEPARATION && (low2 < 0 || h1[i].l < h1[low2].l)) low2 = i;
     }
   if(next < 0 || low2 < 0) return r;
   double price = h1[last].c;
   double range = h1[top].h - h1[bottom].l;
   r.ok = true;
   r.half = (h1[top].h + h1[bottom].l) / 2.0;
   r.quarter = (h1[top].h + h1[next].h + h1[bottom].l + h1[low2].l) / 4.0;
   r.upper = price + range;
   r.lower = price - range;
   return r;
  }

bool MmAtZone(const MmLevels &v, const double low, const double high, const double unit)
  {
   double tol = MM_TOLERANCE * unit;
   if(v.upper >= low - tol && v.upper <= high + tol) return true;
   if(v.half >= low - tol && v.half <= high + tol) return true;
   if(v.quarter >= low - tol && v.quarter <= high + tol) return true;
   if(v.lower >= low - tol && v.lower <= high + tol) return true;
   return false;
  }

//--- очередная закрытая часовая свеча; true — тройка набралась (серия начинается заново)
bool MmCandle(MmStreak &st, const BkBar &c)
  {
   int dir = BkColour(c);
   if(dir == 0)
     {
      st.count = 0;
      return false;
     }
   if(st.count == 0 || st.dir != dir)
     {
      st.dir = dir;
      st.count = 1;
      st.startTime = c.t;
      st.firstLow = c.l;
      st.firstHigh = c.h;
      st.low = c.l;
      st.high = c.h;
      return false;
     }
   st.count = st.count + 1;
   st.low = MathMin(st.low, c.l);
   st.high = MathMax(st.high, c.h);
   if(st.count < 3) return false;
   st.count = 0;
   return true;
  }

//--- вход по набравшейся тройке у уровня
void MmEntry(const MmStreak &st, const MmLevels &v, const double price, const double unit, BkSetup &out)
  {
   BkNoSetup(out);
   if(!v.ok || !MmAtZone(v, st.low, st.high, unit)) return;
   int dir = st.dir;
   double sl = dir > 0 ? st.firstLow : st.firstHigh;
   if(MathAbs(price - sl) < MM_MIN_RISK * unit || (dir > 0 ? sl >= price : sl <= price)) return;
   double target = dir > 0 ? v.upper : v.lower;
   out.valid = true;
   out.dir = dir;
   out.sl = sl;
   out.tp = dir * (target - price) > 0.0 ? target : 0.0;
   out.mode = 1;                              // +10 → безубыток, +20 → +10 …
   out.a = MM_TRAIL_STEP * unit;
   out.b = MM_TRAIL_STEP * unit;
   out.c = 0.0;
   out.signalTime = st.startTime;
  }

#endif
