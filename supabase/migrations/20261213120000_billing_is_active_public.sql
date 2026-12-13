-- A página pública de planos precisa saber se a cobrança está ligada para mostrar
-- (ou não) os valores. A função devolve só um booleano e não lê dado de ninguém.
GRANT EXECUTE ON FUNCTION public.billing_is_active() TO anon;
NOTIFY pgrst, 'reload schema';
