//+------------------------------------------------------------------+
//| Зоны по телам свечей, тренд и свечные фигуры (zonaSham.ts).       |
//| Используют «Зона + Свеча» и «Тренд + Фибо».                        |
//+------------------------------------------------------------------+
#ifndef BK_CORE_ZS
#define BK_CORE_ZS

#include "Common.mqh"

#define ZS_STRENGTH        3
#define ZS_GLOBAL_LOOKBACK 300
#define ZS_LOCAL_LOOKBACK  48
#define ZS_CLUSTER_ATR     0.6
#define ZS_ZONE_MIN_ATR    0.2
#define ZS_BROKEN_ATR      1.0
#define ZS_ATR_PERIOD      14
#define ZS_MIN_RR          1.5
#define ZS_DAILY_LOOKBACK  60

#define SHAPE_HAMMER    0
#define SHAPE_INVERTED  1
#define SHAPE_ENGULFING 2
#define SHAPE_HARAMI    3
#define SHAPE_PIERCING  4
#define SHAPE_DOJISTAR  5
#define SHAPE_TWEEZER   6
#define SHAPE_SOLDIERS  7

struct BkZone
  {
   double top;
   double bottom;
   int    touches;
   long   since;
   int    scope;    // 0 глобальная, 1 локальная
   bool   broken;
  };

struct BkPoint
  {
   double body;
   double extreme;
   int    index;
   long   t;
   int    side;
  };

struct BkShape
  {
   bool ok;
   int  shape;
   int  span;
  };

double ZsBody(const BkBar &x)  { return MathAbs(x.c - x.o); }
double ZsRange(const BkBar &x) { return x.h - x.l; }
double ZsUpper(const BkBar &x) { return x.h - MathMax(x.o, x.c); }
double ZsLower(const BkBar &x) { return MathMin(x.o, x.c) - x.l; }

void ZsZonesOf(const BkBar &all[], const int scope, const double atr, const int strength, BkZone &out[])
  {
   int total = ArraySize(all);
   int from = MathMax(0, total - (scope == 0 ? ZS_GLOBAL_LOOKBACK : ZS_LOCAL_LOOKBACK));
   int m = total - from;
   if(atr <= 0.0 || m < 2 * strength + 2) return;
   BkSwing hs[];
   BkSwing ls[];
   BkSwings(all, from, total, true, strength, hs);
   BkSwings(all, from, total, false, strength, ls);
   int np = ArraySize(hs) + ArraySize(ls);
   BkPoint pts[];
   ArrayResize(pts, np);
   int k = 0;
   for(int i = 0; i < ArraySize(hs); i++)
     {
      pts[k].body = hs[i].body;
      pts[k].extreme = hs[i].price;
      pts[k].index = hs[i].index;
      pts[k].t = hs[i].t;
      pts[k].side = 1;
      k++;
     }
   for(int i = 0; i < ArraySize(ls); i++)
     {
      pts[k].body = ls[i].body;
      pts[k].extreme = ls[i].price;
      pts[k].index = ls[i].index;
      pts[k].t = ls[i].t;
      pts[k].side = -1;
      k++;
     }
   for(int i = 1; i < np; i++)          // сортировка вставками по телу
     {
      BkPoint x = pts[i];
      int j = i - 1;
      while(j >= 0 && pts[j].body > x.body)
        {
         pts[j + 1] = pts[j];
         j--;
        }
      pts[j + 1] = x;
     }
   int i = 0;
   while(i < np)
     {
      int j = i + 1;
      // от первой точки группы, чтобы цепочка близких точек не выросла в огромную зону
      while(j < np && pts[j].body - pts[i].body <= ZS_CLUSTER_ATR * atr) j++;
      int g = j - i;
      bool broken = false;
      if(g < 2)
        {
         for(int q = pts[i].index + 1; q < m && !broken; q++)
            broken = pts[i].side == 1 ? (all[from + q].c >= pts[i].extreme + ZS_BROKEN_ATR * atr) : (all[from + q].c <= pts[i].extreme - ZS_BROKEN_ATR * atr);
         if(!broken)
           {
            i = j;
            continue;
           }
        }
      double pad = MathMax(0.0, ZS_ZONE_MIN_ATR * atr - (pts[j - 1].body - pts[i].body)) / 2.0;
      long since = pts[i].t;
      for(int q = i; q < j; q++) since = MathMin(since, pts[q].t);
      int z = ArraySize(out);
      ArrayResize(out, z + 1);
      out[z].bottom = pts[i].body - pad;
      out[z].top = pts[j - 1].body + pad;
      out[z].touches = g;
      out[z].since = since;
      out[z].scope = scope;
      out[z].broken = broken;
      i = j;
     }
  }

//--- глобальные зоны и те локальные, что не внутри глобальной; по возрастанию
void ZsFindZones(const BkBar &m30[], BkZone &out[])
  {
   double atr = BkAtrN(m30, ArraySize(m30), ZS_ATR_PERIOD);
   BkZone all[];
   BkZone near[];
   ZsZonesOf(m30, 0, atr, ZS_STRENGTH, all);
   ZsZonesOf(m30, 1, atr, 2, near);
   ArrayResize(out, 0);
   for(int i = 0; i < ArraySize(all); i++)
     {
      int k = ArraySize(out);
      ArrayResize(out, k + 1);
      out[k] = all[i];
     }
   for(int i = 0; i < ArraySize(near); i++)
     {
      bool covered = false;
      for(int j = 0; j < ArraySize(all) && !covered; j++)
         if(near[i].bottom <= all[j].top && near[i].top >= all[j].bottom) covered = true;
      if(covered) continue;
      int k = ArraySize(out);
      ArrayResize(out, k + 1);
      out[k] = near[i];
     }
   int n = ArraySize(out);
   for(int i = 1; i < n; i++)
     {
      BkZone x = out[i];
      int j = i - 1;
      while(j >= 0 && out[j].bottom > x.bottom)
        {
         out[j + 1] = out[j];
         j--;
        }
      out[j + 1] = x;
     }
  }

//--- 1 вверх, -1 вниз, 0 боковик (по дневным вершинам и впадинам)
int ZsTrend(const BkBar &d1[])
  {
   int total = ArraySize(d1);
   int from = MathMax(0, total - ZS_DAILY_LOOKBACK);
   BkSwing hs[];
   BkSwing ls[];
   BkSwings(d1, from, total, true, 2, hs);
   BkSwings(d1, from, total, false, 2, ls);
   int nh = ArraySize(hs);
   int nl = ArraySize(ls);
   if(nh < 2 || nl < 2) return 0;
   bool upHighs = hs[nh - 1].price > hs[nh - 2].price;
   bool upLows = ls[nl - 1].price > ls[nl - 2].price;
   if(upHighs && upLows) return 1;
   if(!upHighs && !upLows) return -1;
   return 0;
  }

//--- молот внизу: минимум свечи на минимуме последних пяти
bool ZsAtFallLow(const BkBar &a[], const int i)
  {
   if(i < 5) return true;
   double mn = a[i - 5].l;
   for(int k = i - 5; k < i; k++) mn = MathMin(mn, a[k].l);
   return a[i].l <= mn + 0.1 * ZsRange(a[i]);
  }

BkShape ZsFound(const int shape, const int span)
  {
   BkShape r;
   r.ok = true;
   r.shape = shape;
   r.span = span;
   return r;
  }

//--- фигура на покупку, законченная свечой i (для SELL свечи зеркалятся)
BkShape ZsShapeAt(const BkBar &a[], const int i)
  {
   BkShape none;
   none.ok = false;
   none.shape = -1;
   none.span = 0;
   if(i < 1) return none;
   BkBar c = a[i];
   BkBar p = a[i - 1];
   bool hasPP = i >= 2;
   BkBar pp = a[hasPP ? i - 2 : i - 1];
   if(ZsRange(c) <= 0.0) return none;
   bool up = c.c > c.o;
   bool prevDown = p.c < p.o;
   if(hasPP && pp.c < pp.o && ZsBody(pp) >= 0.5 * ZsRange(pp) && ZsBody(p) <= 0.1 * ZsRange(p) && up && c.c > (pp.o + pp.c) / 2.0)
      return ZsFound(SHAPE_DOJISTAR, 3);
   if(hasPP && up && p.c > p.o && pp.c > pp.o && ZsBody(c) >= 0.5 * ZsRange(c) && ZsBody(p) >= 0.5 * ZsRange(p) && ZsBody(pp) >= 0.5 * ZsRange(pp)
      && c.c > p.c && p.c > pp.c && c.o >= p.o && c.o <= p.c && p.o >= pp.o && p.o <= pp.c)
      return ZsFound(SHAPE_SOLDIERS, 3);
   if(prevDown && up && c.o <= p.c + 0.05 * ZsBody(p) && c.c >= p.o && ZsBody(c) > ZsBody(p))
      return ZsFound(SHAPE_ENGULFING, 2);
   if(prevDown && ZsBody(p) >= 0.5 * ZsRange(p) && c.c >= c.o && MathMax(c.o, c.c) <= p.o && MathMin(c.o, c.c) >= p.c && ZsBody(c) <= 0.6 * ZsBody(p))
      return ZsFound(SHAPE_HARAMI, 2);
   if(ZsLower(c) >= 2 * ZsBody(c) && ZsLower(c) >= 2 * ZsUpper(c) && ZsUpper(c) <= 0.25 * ZsRange(c) && ZsAtFallLow(a, i))
      return ZsFound(SHAPE_HAMMER, 1);
   if(ZsUpper(c) >= 2 * ZsBody(c) && ZsUpper(c) >= 2 * ZsLower(c) && ZsLower(c) <= 0.25 * ZsRange(c) && ZsAtFallLow(a, i))
      return ZsFound(SHAPE_INVERTED, 1);
   if(prevDown && ZsBody(p) >= 0.5 * ZsRange(p) && up && c.o <= p.c + 0.1 * ZsBody(p) && c.c > (p.o + p.c) / 2.0 && c.c < p.o)
      return ZsFound(SHAPE_PIERCING, 2);
   if(prevDown && up && ZsBody(p) >= 0.3 * ZsRange(p) && ZsBody(c) >= 0.3 * ZsRange(c) && MathAbs(c.l - p.l) <= 0.1 * MathMax(ZsRange(p), ZsRange(c))
      && MathAbs(c.o - p.c) <= 0.25 * MathMax(ZsBody(p), ZsBody(c)) && c.c > p.c)
      return ZsFound(SHAPE_TWEEZER, 2);
   return none;
  }

#endif
