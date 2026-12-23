//+------------------------------------------------------------------+
//| «Зона + Тройка» (zonaTroyka.ts)                                    |
//+------------------------------------------------------------------+
#ifndef BK_CORE_ZT
#define BK_CORE_ZT

#include "Common.mqh"

#define ZT_PIVOT       20
#define ZT_ZONE_ATR    0.5
#define ZT_STOP_BUFFER 1.0
#define ZT_KEEP        6
#define ZT_ZONE_AGE    600

struct ZtZone
  {
   long   t;
   double top;
   double bottom;
  };

struct ZtStructure
  {
   int trend;   // 1 вверх, -1 вниз, 0 нет
  };

//--- зоны и тренд по ЗАКРЫТЫМ 4-часовым свечам
ZtStructure ZtBuild(const BkBar &h4[], ZtZone &zones[])
  {
   ZtStructure r;
   r.trend = 0;
   int n = ArraySize(h4);
   BkSwing highs[];
   BkSwing lows[];
   int from = MathMax(ZT_PIVOT, n - ZT_ZONE_AGE) - ZT_PIVOT;
   BkSwings(h4, from, n, true, ZT_PIVOT, highs);
   BkSwings(h4, from, n, false, ZT_PIVOT, lows);
   double atr = 0.0;
   if(n >= 15) atr = BkAtrN(h4, n, 14);
   double width = atr * ZT_ZONE_ATR;
   int nh = ArraySize(highs);
   int nl = ArraySize(lows);
   ArrayResize(zones, 0);
   int count = 0;
   for(int i = MathMax(0, nh - ZT_KEEP); i < nh; i++)
     {
      ArrayResize(zones, count + 1);
      zones[count].t = highs[i].t;
      zones[count].top = highs[i].price;
      zones[count].bottom = highs[i].price - width;
      count++;
     }
   for(int i = MathMax(0, nl - ZT_KEEP); i < nl; i++)
     {
      ArrayResize(zones, count + 1);
      zones[count].t = lows[i].t;
      zones[count].top = lows[i].price + width;
      zones[count].bottom = lows[i].price;
      count++;
     }
   if(nh >= 2 && nl >= 2)
     {
      if(highs[nh - 1].price < highs[nh - 2].price && lows[nl - 1].price < lows[nl - 2].price) r.trend = -1;
      else if(highs[nh - 1].price > highs[nh - 2].price && lows[nl - 1].price > lows[nl - 2].price) r.trend = 1;
     }
   return r;
  }

//--- только что закрылась тройка (ровно три свечи одного цвета) у зоны и по тренду
void ZtDetect(const BkBar &a[], const ZtStructure &s, const ZtZone &zones[], const double lastH4Close, const double price, const double dailySpeed, const double unit, BkSetup &out)
  {
   BkNoSetup(out);
   int n = ArraySize(a);
   if(n < 3 || s.trend == 0 || dailySpeed <= 0.0) return;
   int dir = BkColour(a[n - 1]);
   if(dir == 0) return;
   int run = 0;
   for(int i = n - 1; i >= 0 && BkColour(a[i]) == dir; i--) run++;
   if(run != 3 || dir != s.trend) return;
   BkBar first = a[n - 3];
   bool found = false;
   for(int z = 0; z < ArraySize(zones) && !found; z++)
     {
      bool startIn = first.o >= zones[z].bottom && first.o <= zones[z].top;
      bool priceIn = price >= zones[z].bottom && price <= zones[z].top;
      bool held = dir < 0 ? lastH4Close <= zones[z].top : lastH4Close >= zones[z].bottom;
      found = (startIn || priceIn) && held;
     }
   if(!found) return;
   double sl = dir > 0 ? first.l - ZT_STOP_BUFFER * unit : first.h + ZT_STOP_BUFFER * unit;
   if(dir * (price - sl) <= 0.0) return;
   double step = dailySpeed / 3.0;
   out.valid = true;
   out.dir = dir;
   out.sl = sl;
   out.tp = 0.0;                        // без тейк-профита: только по стопу
   out.mode = 1;                        // шаг 1 → вход, шаг 2 → шаг 1 …
   out.a = step;
   out.b = step;
   out.c = 0.0;
   out.signalTime = first.t;
  }

#endif
