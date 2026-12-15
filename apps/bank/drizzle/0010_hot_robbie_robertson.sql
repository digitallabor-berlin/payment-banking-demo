ALTER TABLE `users` ADD `given_name` text;--> statement-breakpoint
ALTER TABLE `users` ADD `family_name` text;--> statement-breakpoint
ALTER TABLE `users` ADD `birthdate` text;--> statement-breakpoint
ALTER TABLE `users` ADD `place_of_birth` text;--> statement-breakpoint
ALTER TABLE `users` ADD `street_address` text;--> statement-breakpoint
ALTER TABLE `users` ADD `postal_code` text;--> statement-breakpoint
ALTER TABLE `users` ADD `locality` text;--> statement-breakpoint
ALTER TABLE `users` ADD `country` text;--> statement-breakpoint
ALTER TABLE `users` ADD `nationality` text;--> statement-breakpoint
UPDATE `users` SET `given_name` = 'Anna', `family_name` = 'Schmidt', `birthdate` = '1988-04-12', `place_of_birth` = 'Hamburg', `street_address` = 'Lindenweg 5', `postal_code` = '20095', `locality` = 'Hamburg', `country` = 'DE', `nationality` = 'DE' WHERE `id` = 'user_anna';--> statement-breakpoint
UPDATE `users` SET `given_name` = 'Ben', `family_name` = 'Müller', `birthdate` = '1979-11-03', `place_of_birth` = 'München', `street_address` = 'Ahornstraße 21', `postal_code` = '80331', `locality` = 'München', `country` = 'DE', `nationality` = 'DE' WHERE `id` = 'user_ben';
