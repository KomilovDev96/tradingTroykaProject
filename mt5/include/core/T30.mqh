//+------------------------------------------------------------------+
//| «30мин Тройка» (troika30.ts). Время Ташкента: UTC+5.              |
//+------------------------------------------------------------------+
#ifndef BK_CORE_T30
#define BK_CORE_T30

#include "Common.mqh"

#define T30_TZ            18000
#define T30_ANALYSIS_HOUR 8
#define T30_REF_HOUR      12
#define T30_WING          2

struct T30Grid
  {
   bool   ok;
   long   day;      // номер торгового дня по Ташкенту
   double range;    // High − Low свечи 12:00 три дня назад
   double upper1;
   double lower1;
   double upper2;
   double lower2;
  };

struct T30Setup
  {
   bool   ok;
   int    dir;
   long   armedAt;
   double armedPrice;
   double level;
  };

long T30Day(const long t) { return BkDiv(t + T30_TZ, 86400); }
long T30At(const long day, const int hour) { return day * 86400 + hour * 3600 - T30_TZ; }
bool T30Weekend(const long day)
  {
   long weekday = (day + 4) % 7;   // 0 воскресенье
   return weekday == 0 || weekday == 6;
  }

int T30Find(const BkBar &h1[], const long t)
  {
   for(int i = ArraySize(h1) - 1; i >= 0; i--)
      if(h1[i].t == t) return i;
   return -1;
  }

//--- свеча 12:00 три календарных дня назад (с выходных — пятница)
int T30Reference(const BkBar &h1[], const long day)
  {
   long d = day - 3;
   while(T30Weekend(d)) d--;
   for(int i = 0; i < 7; i++)
     {
      if(!T30Weekend(d))
        {
         int c = T30Find(h1, T30At(d, T30_REF_HOUR));
         if(c >= 0 && h1[c].h > h1[c].l) return c;
        }
      d--;
     }
   return -1;
  }

void T30Build(T30Grid &g, const double price, const double range, const long day)
  {
   g.ok = true;
   g.day = day;
   g.range = range;
   g.upper1 = price + range;
   g.lower1 = price - range;
   double step = (g.upper1 - g.lower1) / 3.0;
   g.upper2 = g.upper1 + step;
   g.lower2 = g.lower1 - step;
  }

//--- три последних сформировавшихся экстремума M30; level = 0, если их меньше трёх
double T30Level(const BkBar &m30[], const int dir, const long upTo)
  {
   int n = ArraySize(m30);
   while(n > 0 && m30[n - 1].t + 1800 > upTo) n--;
   double sum = 0.0;
   int found = 0;
   for(int i = n - 1 - T30_WING; i >= T30_WING && found < 3; i--)
     {
      double price = dir > 0 ? m30[i].l : m30[i].h;
      bool formed = true;
      for(int k = 1; k <= T30_WING; k++)
        {
         double a = dir > 0 ? m30[i - k].l : m30[i - k].h;
         double b = dir > 0 ? m30[i + k].l : m30[i + k].h;
         if(dir > 0 ? !(price < a && price < b) : !(price > a && price > b)) formed = false;
        }
      if(formed)
        {
         sum += price;
         found++;
        }
     }
   if(found < 3) return 0.0;
   return sum / (dir > 0 ? 2.98 : 3.0);
  }

//--- один тик: ведёт сетку и взведённый вход; canEnter = нет открытой позиции и не было закрытия
void T30Step(T30Grid &g, T30Setup &s, const BkBar &h1[], const BkBar &m30[], const double price, const long now, const double pip, const bool canEnter, BkSetup &out)
  {
   BkNoSetup(out);
   long day = T30Day(now - T30_ANALYSIS_HOUR * 3600);
   if((!g.ok || g.day != day) && !T30Weekend(day))
     {
      int ref = T30Reference(h1, day);
      if(ref >= 0)
        {
         int eight = T30Find(h1, T30At(day, T30_ANALYSIS_HOUR));
         T30Build(g, eight >= 0 ? h1[eight].o : price, h1[ref].h - h1[ref].l, day);
         s.ok = false;
         if(price >= g.upper2 || price <= g.lower2) T30Build(g, price, g.range, day);
        }
     }
   if(g.ok)
     {
      bool up = price >= g.upper2;
      if(up || price <= g.lower2)
        {
         int dir = up ? -1 : 1;
         double level = T30Level(m30, dir, now);
         s.ok = level > 0.0;
         s.dir = dir;
         s.armedAt = now;
         s.armedPrice = price;
         s.level = level;
         T30Build(g, price, g.range, g.day);
        }
     }
   if(!s.ok || !g.ok || !canEnter) return;
   bool reached = s.level >= s.armedPrice ? price >= s.level : price <= s.level;
   if(!reached) return;
   out.valid = true;
   out.dir = s.dir;
   out.sl = price - s.dir * 40.0 * pip;
   out.tp = price + s.dir * 40.0 * pip;
   out.signalTime = s.armedAt;
   s.ok = false;
  }

#endif
