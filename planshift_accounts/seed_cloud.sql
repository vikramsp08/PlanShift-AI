DO $demo$
BEGIN
  IF to_regclass('public.demo_students') IS NULL THEN
    CREATE TABLE public.demo_students (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100),
      email VARCHAR(150),
      marks INT
    );
    INSERT INTO public.demo_students (name, email, marks)
    SELECT 'Student_' || i, 'student' || i || '@example.com', (i * 37) % 101
    FROM generate_series(1, 100000) AS i;
    CREATE INDEX idx_demo_students_email ON public.demo_students(email);
    ANALYZE public.demo_students;
  END IF;
END;
$demo$;
SELECT count(*) FROM public.demo_students;
