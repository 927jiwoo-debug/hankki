-- 한끼노트 DB 스키마 + 샘플 레시피
-- 실행: mysql -u hankki -p hankki < schema.sql  (setup-hankki.sh 가 자동 실행)
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS Customers (
  cust_id VARCHAR(100) PRIMARY KEY,            -- 이메일 가입은 입력한 ID, 소셜은 google:12345 형태
  passwd VARCHAR(100) NULL,                    -- 소셜 계정은 NULL
  cust_name VARCHAR(50) NOT NULL,
  m_phone VARCHAR(20) NULL,
  provider VARCHAR(20) NOT NULL DEFAULT 'local',
  provider_id VARCHAR(100) NULL,
  a_term CHAR(1) DEFAULT 'N', a_privacy CHAR(1) DEFAULT 'N', a_marketing CHAR(1) DEFAULT 'N',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  role VARCHAR(10) NOT NULL DEFAULT 'user',    -- user 또는 admin
  status CHAR(1) NOT NULL DEFAULT 'A'          -- A 정상, S 정지
);
CREATE TABLE IF NOT EXISTS Profiles (           -- SFR-002
  cust_id VARCHAR(100) PRIMARY KEY,
  diet VARCHAR(20) DEFAULT '일반',
  allergies VARCHAR(200) DEFAULT '',
  cuisines VARCHAR(200) DEFAULT '',
  onboarded CHAR(1) DEFAULT 'N',
  FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS Recipes (
  recipe_id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(100) NOT NULL, emoji VARCHAR(8) DEFAULT '🍽', category VARCHAR(20),
  cook_min INT, level VARCHAR(10), diet_tags VARCHAR(100) DEFAULT '', intro TEXT,
  author_id VARCHAR(100) NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX idx_recipes_author (author_id)
);
CREATE TABLE IF NOT EXISTS Recipe_ings (recipe_id INT, ing_name VARCHAR(30), PRIMARY KEY (recipe_id, ing_name),
  INDEX idx_ing_name (ing_name),                -- PER-001: 재료 검색 속도
  FOREIGN KEY (recipe_id) REFERENCES Recipes(recipe_id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS Recipe_allergens (recipe_id INT, allergen VARCHAR(20), PRIMARY KEY (recipe_id, allergen),
  FOREIGN KEY (recipe_id) REFERENCES Recipes(recipe_id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS Recipe_steps (recipe_id INT, step_no INT, content VARCHAR(300), timer_sec INT DEFAULT 0,
  PRIMARY KEY (recipe_id, step_no), FOREIGN KEY (recipe_id) REFERENCES Recipes(recipe_id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS Fridge (cust_id VARCHAR(100), ing_name VARCHAR(30), PRIMARY KEY (cust_id, ing_name),
  FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS Cook_logs (          -- SFR-007
  log_id INT AUTO_INCREMENT PRIMARY KEY, cust_id VARCHAR(100), recipe_id INT,
  note VARCHAR(150), photo MEDIUMBLOB NULL, cooked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cook_user (cust_id, cooked_at),
  FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE,
  FOREIGN KEY (recipe_id) REFERENCES Recipes(recipe_id));
CREATE TABLE IF NOT EXISTS Reviews (            -- SFR-009
  review_id INT AUTO_INCREMENT PRIMARY KEY, recipe_id INT, cust_id VARCHAR(100),
  score TINYINT NOT NULL, comment VARCHAR(120), created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_review_recipe (recipe_id),
  FOREIGN KEY (recipe_id) REFERENCES Recipes(recipe_id),
  FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS Shop_list (          -- SFR-010
  item_id INT AUTO_INCREMENT PRIMARY KEY, cust_id VARCHAR(100), name VARCHAR(30), done CHAR(1) DEFAULT 'N',
  UNIQUE (cust_id, name), FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE);

-- 샘플 레시피 (테이블이 비어 있을 때만 입력)
INSERT INTO Recipes (recipe_id, title, emoji, category, cook_min, level, diet_tags) SELECT 1, '김치볶음밥', '🍳', '한식', 15, '쉬움', '' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Recipes WHERE recipe_id = 1);
INSERT IGNORE INTO Recipe_ings VALUES (1, '김치'), (1, '밥'), (1, '달걀'), (1, '대파'), (1, '참기름');
INSERT IGNORE INTO Recipe_allergens VALUES (1, '달걀');
INSERT IGNORE INTO Recipe_steps VALUES (1, 1, '대파를 송송 썰고 김치를 잘게 자릅니다', 0), (1, 2, '팬에 대파와 김치를 넣고 3분 볶습니다', 180), (1, 3, '밥을 넣고 5분 더 볶은 뒤 참기름을 두릅니다', 300), (1, 4, '달걀프라이를 올려 완성합니다', 0);
INSERT INTO Recipes (recipe_id, title, emoji, category, cook_min, level, diet_tags) SELECT 2, '된장찌개', '🍲', '한식', 25, '쉬움', '채식' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Recipes WHERE recipe_id = 2);
INSERT IGNORE INTO Recipe_ings VALUES (2, '된장'), (2, '두부'), (2, '애호박'), (2, '양파'), (2, '대파');
INSERT IGNORE INTO Recipe_allergens VALUES (2, '대두');
INSERT IGNORE INTO Recipe_steps VALUES (2, 1, '애호박과 양파, 두부를 한입 크기로 썹니다', 0), (2, 2, '물에 된장을 풀어 끓입니다', 300), (2, 3, '채소를 넣고 7분 끓입니다', 420), (2, 4, '두부와 대파를 넣고 2분 더 끓입니다', 120);
INSERT INTO Recipes (recipe_id, title, emoji, category, cook_min, level, diet_tags) SELECT 3, '토마토 달걀볶음', '🍅', '중식', 10, '쉬움', '채식,다이어트' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Recipes WHERE recipe_id = 3);
INSERT IGNORE INTO Recipe_ings VALUES (3, '토마토'), (3, '달걀'), (3, '대파'), (3, '설탕');
INSERT IGNORE INTO Recipe_allergens VALUES (3, '달걀');
INSERT IGNORE INTO Recipe_steps VALUES (3, 1, '토마토를 깍둑썰기 합니다', 0), (3, 2, '달걀을 풀어 반숙으로 볶아 덜어둡니다', 60), (3, 3, '토마토와 설탕을 넣고 3분 볶습니다', 180), (3, 4, '달걀을 다시 넣고 섞어 완성합니다', 0);
INSERT INTO Recipes (recipe_id, title, emoji, category, cook_min, level, diet_tags) SELECT 4, '크림 파스타', '🍝', '양식', 25, '보통', '' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Recipes WHERE recipe_id = 4);
INSERT IGNORE INTO Recipe_ings VALUES (4, '파스타면'), (4, '우유'), (4, '베이컨'), (4, '마늘'), (4, '양파');
INSERT IGNORE INTO Recipe_allergens VALUES (4, '우유'), (4, '밀');
INSERT IGNORE INTO Recipe_steps VALUES (4, 1, '면을 8분 삶습니다', 480), (4, 2, '베이컨, 마늘, 양파를 볶습니다', 240), (4, 3, '우유를 넣고 졸입니다', 180), (4, 4, '면을 넣고 소스와 섞습니다', 0);
INSERT INTO Recipes (recipe_id, title, emoji, category, cook_min, level, diet_tags) SELECT 5, '두부 샐러드', '🥗', '샐러드', 10, '쉬움', '채식,다이어트' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Recipes WHERE recipe_id = 5);
INSERT IGNORE INTO Recipe_ings VALUES (5, '두부'), (5, '양상추'), (5, '방울토마토'), (5, '올리브유');
INSERT IGNORE INTO Recipe_allergens VALUES (5, '대두');
INSERT IGNORE INTO Recipe_steps VALUES (5, 1, '양상추를 씻어 물기를 뺍니다', 0), (5, 2, '두부를 깍둑썰기 하고 토마토는 반으로 자릅니다', 0), (5, 3, '올리브유를 뿌려 버무립니다', 0);
INSERT INTO Recipes (recipe_id, title, emoji, category, cook_min, level, diet_tags) SELECT 6, '닭가슴살 덮밥', '🍛', '한식', 20, '보통', '다이어트' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Recipes WHERE recipe_id = 6);
INSERT IGNORE INTO Recipe_ings VALUES (6, '닭가슴살'), (6, '밥'), (6, '양파'), (6, '간장'), (6, '달걀');
INSERT IGNORE INTO Recipe_allergens VALUES (6, '달걀'), (6, '대두');
INSERT IGNORE INTO Recipe_steps VALUES (6, 1, '닭가슴살과 양파를 먹기 좋게 썹니다', 0), (6, 2, '닭가슴살을 5분 볶습니다', 300), (6, 3, '양파와 간장을 넣고 3분 더 볶습니다', 180), (6, 4, '밥 위에 올리고 달걀을 얹습니다', 0);
INSERT INTO Recipes (recipe_id, title, emoji, category, cook_min, level, diet_tags) SELECT 7, '새우 알리오올리오', '🍤', '양식', 20, '보통', '' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Recipes WHERE recipe_id = 7);
INSERT IGNORE INTO Recipe_ings VALUES (7, '스파게티면'), (7, '새우'), (7, '마늘'), (7, '올리브유'), (7, '고추');
INSERT IGNORE INTO Recipe_allergens VALUES (7, '새우'), (7, '밀');
INSERT IGNORE INTO Recipe_steps VALUES (7, 1, '면을 7분 삶습니다', 420), (7, 2, '올리브유에 마늘과 고추를 향이 나도록 볶습니다', 120), (7, 3, '새우를 넣고 3분 익힙니다', 180), (7, 4, '면과 면수를 넣고 섞습니다', 0);
INSERT INTO Recipes (recipe_id, title, emoji, category, cook_min, level, diet_tags) SELECT 8, '감자전', '🥔', '한식', 20, '쉬움', '채식' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM Recipes WHERE recipe_id = 8);
INSERT IGNORE INTO Recipe_ings VALUES (8, '감자'), (8, '소금'), (8, '식용유');
INSERT IGNORE INTO Recipe_steps VALUES (8, 1, '감자를 갈아 물기를 짭니다', 0), (8, 2, '소금을 넣고 반죽합니다', 0), (8, 3, '기름 두른 팬에 앞뒤 3분씩 굽습니다', 180);

-- 커뮤니티 게시판
CREATE TABLE IF NOT EXISTS Posts (
  post_id INT AUTO_INCREMENT PRIMARY KEY,
  cust_id VARCHAR(100) NOT NULL, category VARCHAR(10) NOT NULL,
  title VARCHAR(60) NOT NULL, body TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_post_cat (category, post_id), INDEX idx_post_user (cust_id, created_at),
  FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS Post_comments (
  comment_id INT AUTO_INCREMENT PRIMARY KEY,
  post_id INT NOT NULL, cust_id VARCHAR(100) NOT NULL, body VARCHAR(300) NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pc_post (post_id, comment_id),
  FOREIGN KEY (post_id) REFERENCES Posts(post_id) ON DELETE CASCADE,
  FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE
);
