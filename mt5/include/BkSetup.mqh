//+------------------------------------------------------------------+
//| BkSetup.mqh — сигнал стратегии и план ведения стопа               |
//| Файл без вызовов терминала: его же проверяют тесты сайта.         |
//+------------------------------------------------------------------+
#ifndef BK_SETUP_MQH
#define BK_SETUP_MQH

//--- свеча: t — открытие в UTC, секунды
struct BkBar
  {
   long   t;
   double o;
   double h;
   double l;
   double c;
  };

struct BkSetup
  {
   bool   valid;
   int    dir;          // 1 = BUY, -1 = SELL
   double sl;
   double tp;           // 0 = без тейк-профита
   int    mode;         // 0 = стоп не двигается, 1 = трейлинг шагами, 2 = две ступени
   double a;            // mode 1: первый порог;   mode 2: порог безубытка
   double b;            // mode 1: размер шага;    mode 2: второй порог
   double c;            // mode 1: что фиксируется на первом пороге; mode 2: на втором
   long   signalTime;   // свеча сигнала (UTC), чтобы не входить по ней дважды
  };

//--- сколько прибыли (в цене от входа) должно быть защищено стопом; -1 = пока не двигать
double BkLocked(const int mode, const double a, const double b, const double c, const double profit)
  {
   if(a <= 0.0) return -1.0;
   if(mode == 1)
     {
      if(b <= 0.0 || profit < a) return -1.0;
      return c + MathFloor((profit - a) / b) * b;
     }
   if(mode == 2)
     {
      if(b > 0.0 && profit >= b) return c;
      if(profit >= a) return 0.0;
     }
   return -1.0;
  }

#endif
