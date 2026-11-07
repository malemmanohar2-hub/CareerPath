-- Phase 4: starter skills catalogue. Students can also add their own skill names; recruiters match on these.
INSERT IGNORE INTO skills (name, category) VALUES
  ('Java','LANGUAGE'),('Python','LANGUAGE'),('JavaScript','LANGUAGE'),('TypeScript','LANGUAGE'),('C','LANGUAGE'),
  ('C++','LANGUAGE'),('C#','LANGUAGE'),('Go','LANGUAGE'),('Kotlin','LANGUAGE'),('Swift','LANGUAGE'),('PHP','LANGUAGE'),
  ('Ruby','LANGUAGE'),('Rust','LANGUAGE'),('SQL','LANGUAGE'),('R','LANGUAGE'),('Dart','LANGUAGE'),('HTML','LANGUAGE'),
  ('CSS','LANGUAGE'),
  ('Spring Boot','FRAMEWORK'),('Spring Framework','FRAMEWORK'),('Hibernate','FRAMEWORK'),('React','FRAMEWORK'),
  ('Angular','FRAMEWORK'),('Vue.js','FRAMEWORK'),('Node.js','FRAMEWORK'),('Express.js','FRAMEWORK'),('Django','FRAMEWORK'),
  ('Flask','FRAMEWORK'),('FastAPI','FRAMEWORK'),('.NET','FRAMEWORK'),('Laravel','FRAMEWORK'),('Next.js','FRAMEWORK'),
  ('Tailwind CSS','FRAMEWORK'),('Bootstrap','FRAMEWORK'),('Flutter','FRAMEWORK'),('React Native','FRAMEWORK'),
  ('TensorFlow','FRAMEWORK'),('PyTorch','FRAMEWORK'),('Pandas','FRAMEWORK'),('NumPy','FRAMEWORK'),
  ('MySQL','DATABASE'),('PostgreSQL','DATABASE'),('MongoDB','DATABASE'),('Oracle','DATABASE'),('Redis','DATABASE'),
  ('SQLite','DATABASE'),('Firebase','DATABASE'),
  ('Git','TOOL'),('GitHub','TOOL'),('Docker','TOOL'),('Kubernetes','TOOL'),('Jenkins','TOOL'),('Linux','TOOL'),
  ('Postman','TOOL'),('Maven','TOOL'),('JIRA','TOOL'),('Figma','TOOL'),('Selenium','TOOL'),('REST APIs','TOOL'),
  ('Microservices','TOOL'),('Machine Learning','TOOL'),('Data Structures','TOOL'),('Algorithms','TOOL'),
  ('AWS','CLOUD'),('Azure','CLOUD'),('Google Cloud','CLOUD'),
  ('Communication','SOFT'),('Teamwork','SOFT'),('Problem Solving','SOFT'),('Leadership','SOFT'),
  ('Time Management','SOFT');
