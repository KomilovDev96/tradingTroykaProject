//+------------------------------------------------------------------+
//| «TR Trend Fibo» (trFibo.ts, trfStrategy.ts)                        |
//+------------------------------------------------------------------+
#ifndef BK_CORE_TRF
#define BK_CORE_TRF

#include "Common.mqh"

#define TRF_SWING        7
#define TRF_LOOKBACK_MIN 5
#define TRF_LOOKBACK_MAX 60
#define TRF_LOOKBACK_DEF 20
#define TRF_FALLBACK_ATR 1.5
#define TRF_MIN_CANDLES  40

struct TrfSignal
  {
   bool   ok;       // пробой на последней свече
   int    dir;
   long   time;
   double stop;
   double tp1;
   double tp2;
   double tp3;
  };

struct TrfPivot
  {
   int    index;
   double price;
  };

//--- прогон индикатора по всем свечам; результат — пробой на последней
TrfSignal TrfDetect(const BkBar &a[])
  {
   TrfSignal r;
   r.ok = false;
   int n = ArraySize(a);
   if(n < TRF_MIN_CANDLES) return r;
   TrfPivot h1;
   TrfPivot h2;
   TrfPivot l1;
   TrfPivot l2;
   h1.index = -1;
   h2.index = -1;
   l1.index = -1;
   l2.index = -1;
   bool bearLive = false;
   bool bullLive = false;
   double bearIndex = 0.0;
   double bearPrice = 0.0;
   double bearSlope = 0.0;
   double bullIndex = 0.0;
   double bullPrice = 0.0;
   double bullSlope = 0.0;
   bool hadBear = false;
   bool hadBull = false;
   double prevBear = 0.0;
   double prevBull = 0.0;

   for(int i = 0; i < n; i++)
     {
      int p = i - TRF_SWING;
      if(p >= TRF_SWING)
        {
         bool isHigh = true;
         bool isLow = true;
         for(int m = 1; m <= TRF_SWING && (isHigh || isLow); m++)
           {
            if(!(a[p].h > a[p - m].h && a[p].h >= a[p + m].h)) isHigh = false;
            if(!(a[p].l < a[p - m].l && a[p].l <= a[p + m].l)) isLow = false;
           }
         if(isHigh)
           {
            h2.index = h1.index;
            h2.price = h1.price;
            h1.index = p;
            h1.price = a[p].h;
           }
         if(isLow)
           {
            l2.index = l1.index;
            l2.price = l1.price;
            l1.index = p;
            l1.price = a[p].l;
           }
        }
      if(h1.index >= 0 && h2.index >= 0 && h2.price > h1.price && h1.index > h2.index)
        {
         bearIndex = h2.index;
         bearPrice = h2.price;
         bearSlope = (h1.price - h2.price) / (h1.index - h2.index);
         bearLive = true;
        }
      if(l1.index >= 0 && l2.index >= 0 && l1.price > l2.price && l1.index > l2.index)
        {
         bullIndex = l2.index;
         bullPrice = l2.price;
         bullSlope = (l1.price - l2.price) / (l1.index - l2.index);
         bullLive = true;
        }
      bool bearNow = bearLive && h1.index >= 0 && h2.index >= 0 && h1.index > h2.index;
      bool bullNow = bullLive && l1.index >= 0 && l2.index >= 0 && l1.index > l2.index;
      double bearAt = bearNow ? bearPrice + bearSlope * (i - bearIndex) : 0.0;
      double bullAt = bullNow ? bullPrice + bullSlope * (i - bullIndex) : 0.0;
      double close = a[i].c;
      bool buy = false;
      bool sell = false;
      if(bearNow && close > bearAt && (!hadBear || a[i - 1].c <= prevBear))
        {
         buy = true;
         bearLive = false;
        }
      if(bullNow && close < bullAt && (!hadBull || a[i - 1].c >= prevBull))
        {
         sell = true;
         bullLive = false;
        }
      hadBear = bearNow;
      prevBear = bearAt;
      hadBull = bullNow;
      prevBull = bullAt;
      if(i != n - 1 || (!buy && !sell)) continue;

      int dir = sell ? -1 : 1;
      double entry = close;
      int older = dir > 0 ? h2.index : l2.index;
      int lookback = older >= 0 ? MathMin(MathMax(i - older, TRF_LOOKBACK_MIN), TRF_LOOKBACK_MAX) : TRF_LOOKBACK_DEF;
      int from = MathMax(0, i - lookback + 1);
      double extreme = dir > 0 ? a[from].l : a[from].h;
      for(int k = from; k <= i; k++) extreme = dir > 0 ? MathMin(extreme, a[k].l) : MathMax(extreme, a[k].h);
      bool beyond = dir > 0 ? extreme < entry : extreme > entry;
      double atr = BkAtrN(a, i + 1, 14);
      double stop = beyond ? extreme : entry - dir * atr * TRF_FALLBACK_ATR;
      double range = MathAbs(entry - stop);
      r.ok = true;
      r.dir = dir;
      r.time = a[i].t;
      r.stop = stop;
      r.tp1 = stop + dir * range * 1.618;
      r.tp2 = stop + dir * range * 2.618;
      r.tp3 = stop + dir * range * 4.236;
     }
   return r;
  }

//--- позиция по цене исполнения; пусто, если цена уже вышла из коридора стоп…TP1
void TrfBuild(const TrfSignal &t, const double price, BkSetup &out)
  {
   BkNoSetup(out);
   if(!t.ok) return;
   bool inCorridor = t.dir > 0 ? (price > t.stop && price < t.tp1) : (price < t.stop && price > t.tp1);
   if(!inCorridor) return;
   out.valid = true;
   out.dir = t.dir;
   out.sl = t.stop;
   out.tp = t.tp3;
   out.mode = 2;                          // TP1 → стоп на вход, TP2 → стоп на TP1
   out.a = MathAbs(t.tp1 - price);
   out.b = MathAbs(t.tp2 - price);
   out.c = MathAbs(t.tp1 - price);
   out.signalTime = t.time;
  }

#endif
