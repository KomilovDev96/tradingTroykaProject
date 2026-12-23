//+------------------------------------------------------------------+
//| «Классические зоны» (srZone.ts)                                    |
//+------------------------------------------------------------------+
#ifndef BK_CORE_SR
#define BK_CORE_SR

#include "Common.mqh"

#define SR_STRENGTH        3
#define SR_ZONE_LOOKBACK   120
#define SR_CLUSTER_ATR     0.6
#define SR_ZONE_MIN_ATR    0.2
#define SR_ATR_PERIOD      14
#define SR_MIN_RR          2.0
#define SR_FILL_RR         1.6
#define SR_STOP_ATR        0.3
#define SR_PATTERN_ATR     0.6
#define SR_RETEST_WINDOW   20

#define SR_HAMMER   0
#define SR_INVERTED 1
#define SR_ENGULF   2
#define SR_DOJISTAR 3
#define SR_PIERCING 4

struct SrZone
  {
   double top;
   double bottom;
   int    touches;
   long   since;
  };

struct SrShape
  {
   bool ok;
   int  shape;
   int  span;
  };

double SrBody(const BkBar &x)  { return MathAbs(x.c - x.o); }
double SrRange(const BkBar &x) { return x.h - x.l; }
double SrUpper(const BkBar &x) { return x.h - MathMax(x.o, x.c); }
double SrLower(const BkBar &x) { return MathMin(x.o, x.c) - x.l; }

//--- часовые свечи из пятнадцатиминутных
void SrToH1(const BkBar &m15[], BkBar &out[])
  {
   ArrayResize(out, 0, 512);
   int n = 0;
   for(int i = 0; i < ArraySize(m15); i++)
     {
      long bucket = m15[i].t - (m15[i].t % 3600);
      if(n > 0 && out[n - 1].t == bucket)
        {
         out[n - 1].h = MathMax(out[n - 1].h, m15[i].h);
         out[n - 1].l = MathMin(out[n - 1].l, m15[i].l);
         out[n - 1].c = m15[i].c;
         continue;
        }
      ArrayResize(out, n + 1, 512);
      out[n].t = bucket;
      out[n].o = m15[i].o;
      out[n].h = m15[i].h;
      out[n].l = m15[i].l;
      out[n].c = m15[i].c;
      n++;
     }
  }

//--- зоны из первых count часовых свечей
void SrFindZones(const BkBar &h1[], const int count, SrZone &out[])
  {
   ArrayResize(out, 0);
   int from = MathMax(0, count - SR_ZONE_LOOKBACK);
   BkBar recent[];
   ArrayResize(recent, count - from);
   for(int i = from; i < count; i++) recent[i - from] = h1[i];
   int m = ArraySize(recent);
   double atr = BkAtrN(recent, m, SR_ATR_PERIOD);
   if(atr <= 0.0) return;
   BkSwing hs[];
   BkSwing ls[];
   BkSwings(recent, 0, m, true, SR_STRENGTH, hs);
   BkSwings(recent, 0, m, false, SR_STRENGTH, ls);
   int np = ArraySize(hs) + ArraySize(ls);
   BkSwing pts[];
   ArrayResize(pts, np);
   int k = 0;
   for(int i = 0; i < ArraySize(hs); i++)
     {
      pts[k] = hs[i];
      k++;
     }
   for(int i = 0; i < ArraySize(ls); i++)
     {
      pts[k] = ls[i];
      k++;
     }
   for(int i = 1; i < np; i++)
     {
      BkSwing x = pts[i];
      int j = i - 1;
      while(j >= 0 && pts[j].price > x.price)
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
      while(j < np && pts[j].price - pts[i].price <= SR_CLUSTER_ATR * atr) j++;
      if(j - i < 2)
        {
         i = j;
         continue;
        }
      double pad = MathMax(0.0, SR_ZONE_MIN_ATR * atr - (pts[j - 1].price - pts[i].price)) / 2.0;
      long since = pts[i].t;
      for(int q = i; q < j; q++) since = MathMin(since, pts[q].t);
      int z = ArraySize(out);
      ArrayResize(out, z + 1);
      out[z].bottom = pts[i].price - pad;
      out[z].top = pts[j - 1].price + pad;
      out[z].touches = j - i;
      out[z].since = since;
      i = j;
     }
  }

bool SrAtFallLow(const BkBar &a[], const int i)
  {
   if(i < 5) return true;
   double mn = a[i - 5].l;
   for(int k = i - 5; k < i; k++) mn = MathMin(mn, a[k].l);
   return a[i].l <= mn + 0.1 * SrRange(a[i]);
  }

SrShape SrFound(const int shape, const int span)
  {
   SrShape r;
   r.ok = true;
   r.shape = shape;
   r.span = span;
   return r;
  }

//--- sell = свечи зеркальные: там разрешены звезда, поглощение, «тучи» и молот (падающая звезда)
SrShape SrShapeAt(const BkBar &a[], const int i, const bool sell)
  {
   SrShape none;
   none.ok = false;
   none.shape = -1;
   none.span = 0;
   if(i < 1) return none;
   BkBar c = a[i];
   BkBar p = a[i - 1];
   bool hasPP = i >= 2;
   BkBar pp = a[hasPP ? i - 2 : i - 1];
   if(SrRange(c) <= 0.0) return none;
   bool up = c.c > c.o;
   bool prevDown = p.c < p.o;
   if(hasPP && pp.c < pp.o && SrBody(pp) >= 0.5 * SrRange(pp) && SrBody(p) <= 0.1 * SrRange(p) && up && c.c > (pp.o + pp.c) / 2.0)
      return SrFound(SR_DOJISTAR, 3);
   if(prevDown && up && c.o <= p.c + 0.05 * SrBody(p) && c.c >= p.o && SrBody(c) > SrBody(p))
      return SrFound(SR_ENGULF, 2);
   if(SrLower(c) >= 2 * SrBody(c) && SrLower(c) >= 2 * SrUpper(c) && SrUpper(c) <= 0.25 * SrRange(c) && SrAtFallLow(a, i))
      return SrFound(SR_HAMMER, 1);
   if(!sell && SrUpper(c) >= 2 * SrBody(c) && SrUpper(c) >= 2 * SrLower(c) && SrLower(c) <= 0.25 * SrRange(c) && SrAtFallLow(a, i))
      return SrFound(SR_INVERTED, 1);
   if(sell && prevDown && SrBody(p) >= 0.5 * SrRange(p) && up && c.o <= p.c + 0.1 * SrBody(p) && c.c > (p.o + p.c) / 2.0 && c.c < p.o)
      return SrFound(SR_PIERCING, 2);
   return none;
  }

//--- пробитая нисходящая линия, к которой цена вернулась; возвращает первый максимум линии или 0 через ok
bool SrRetestOk(const BkBar &a[], const int i, const double atr, double &prevHigh[])
  {
   BkSwing highs[];
   BkSwings(a, 0, i, true, SR_STRENGTH, highs);
   int n = ArraySize(highs);
   if(n < 2) return false;
   BkSwing sb = highs[n - 1];
   BkSwing sa = highs[n - 2];
   if(!(sb.price < sa.price)) return false;
   double slope = (sb.price - sa.price) / (sb.index - sa.index);
   int broken = -1;
   for(int j = sb.index + 1; j < i; j++)
     {
      double level = sb.price + slope * (j - sb.index);
      if(broken < 0)
        {
         if(a[j].c > level) broken = j;
        }
      else if(a[j].c < level - SR_STOP_ATR * atr) return false;   // ложный пробой
     }
   if(broken < 0 || i - broken > SR_RETEST_WINDOW) return false;
   double now = sb.price + slope * (i - sb.index);
   if(!(a[i].l <= now + 0.2 * atr && a[i].c > now)) return false;
   prevHigh[0] = sa.price;
   return true;
  }

//--- одна сторона в «пространстве BUY»; a заканчивается проверяемой свечой
void SrBuySetup(const BkBar &a[], const BkBar &h1[], const bool sell, BkSetup &out)
  {
   BkNoSetup(out);
   int i = ArraySize(a) - 1;
   BkBar c = a[i];
   SrShape found = SrShapeAt(a, i, sell);
   if(!found.ok) return;
   double atr = BkAtrN(a, i + 1, SR_ATR_PERIOD);
   int first = i - found.span + 1;
   double low = a[first].l;
   double high = a[first].h;
   for(int k = first; k <= i; k++)
     {
      low = MathMin(low, a[k].l);
      high = MathMax(high, a[k].h);
     }
   if(high - low < SR_PATTERN_ATR * atr || c.c <= c.o - 0.5 * SrRange(c)) return;

   // зоны, известные до начала фигуры
   int before = 0;
   while(before < ArraySize(h1) && h1[before].t + 3600 <= a[first].t) before++;
   SrZone zones[];
   SrFindZones(h1, before, zones);
   int from = MathMax(0, i - found.span - 7);
   int zone = -1;
   for(int z = 0; z < ArraySize(zones); z++)
     {
      if(!(low <= zones[z].top && c.c > zones[z].bottom && c.c < zones[z].top + 2 * atr)) continue;
      bool cameDown = false;
      for(int k = from; k < i - found.span + 1 && !cameDown; k++) cameDown = a[k].c > zones[z].top;
      if(!cameDown) continue;
      if(zone < 0 || zones[z].touches > zones[zone].touches) zone = z;
     }
   double prevHigh[1];
   prevHigh[0] = 0.0;
   bool retested = false;
   if(zone < 0) retested = SrRetestOk(a, i, atr, prevHigh);
   if(zone < 0 && !retested) return;

   double entry = c.c;
   double sl = MathMin(low, zone >= 0 ? zones[zone].bottom : low) - SR_STOP_ATR * atr;
   int next = -1;
   for(int z = 0; z < ArraySize(zones); z++)
     {
      if(!(zones[z].bottom > entry)) continue;
      if(next < 0 || zones[z].bottom < zones[next].bottom) next = z;
     }
   if(next < 0 && !retested) return;
   double tp = next >= 0 ? zones[next].bottom : prevHigh[0];
   double risk = entry - sl;
   if(risk <= 0.0 || (tp - entry) / risk < SR_MIN_RR) return;
   out.valid = true;
   out.dir = 1;
   out.sl = sl;
   out.tp = tp;
   out.signalTime = c.t;
  }

//--- сетап, законченный последней закрытой свечой M15
void SrDetect(const BkBar &closed[], BkSetup &out)
  {
   BkNoSetup(out);
   if(ArraySize(closed) < 40) return;
   BkBar h1[];
   SrToH1(closed, h1);
   SrBuySetup(closed, h1, false, out);
   if(out.valid) return;
   BkBar m[];
   BkBar mh[];
   BkMirror(closed, m);
   BkMirror(h1, mh);
   SrBuySetup(m, mh, true, out);
   if(!out.valid) return;
   out.dir = -1;
   out.sl = -out.sl;
   out.tp = -out.tp;
  }

#endif
