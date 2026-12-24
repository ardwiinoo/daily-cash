## ADDED Requirements

### Requirement: Recovery phrase generation
The client SHALL generate the recovery phrase as 12 English BIP-39 words from 128 bits of entropy taken from `crypto.getRandomValues`. The phrase SHALL stay in memory only: it SHALL NOT be written to storage, sent to the server, logged, or placed in a URL. A phrase SHALL be accepted for sign-in only if it has 12 words, every word is in the word list, and the BIP-39 checksum is valid.

#### Scenario: Entropy size and word count
- **WHEN** a phrase is generated
- **THEN** it has exactly 12 words and decodes to exactly 16 bytes of entropy

#### Scenario: Checksum rejects a typo
- **WHEN** a valid phrase has one word replaced by another word from the list such that the checksum no longer matches
- **THEN** validation rejects it before any network call

#### Scenario: Phrase never leaves memory
- **WHEN** the sign-up and sign-in flows run end to end in a test with storage and network spies
- **THEN** no request body, URL, cookie, `localStorage`, `sessionStorage`, IndexedDB record, or log line contains any word sequence of the phrase

### Requirement: Key derivation is locked and versioned
The client SHALL derive all keys from the 16 bytes of phrase entropy (not from the BIP-39 seed) with HKDF-SHA-256, using salt = the UTF-8 bytes of `kas/v1/hkdf-salt` and output length 32 bytes, with exactly these `info` labels (UTF-8): `kas/v1/auth_lookup`, `kas/v1/auth_secret`, `kas/v1/enc_key`. `auth_lookup` and `auth_secret` SHALL be sent as unpadded base64url strings of their 32 bytes. `enc_key` SHALL never leave the client. The labels, salt, input bytes, and output encoding SHALL NOT change without a new `v` and a migration plan, because any change makes all existing data unreadable.

#### Scenario: Fixed test vector
- **WHEN** the entropy is 16 zero bytes (the phrase `abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about`, a public test phrase)
- **THEN** `auth_lookup` is `8d3c8543af9155fabf85f0fde7fc948f517e8637438c37fd3974a3c1ed966e1b` (hex), base64url `jTyFQ6-RVfq_hfD95_yUj1F-hjdDjDf9OXSjwe2Wbhs`
- **AND** `auth_secret` is `e2c2f93d2f59f6406935a251d620ca3b2fd8eba690acc12fd6ef825b36954a2f` (hex), base64url `4sL5PS9Z9kBpNaJR1iDKOy_Y66aQrMEv1u-CWzaVSi8`
- **AND** `enc_key` is `2b438c2ce4b0aa7bb6d147c250abbab5755a51710cb727d8104a221ef7ce3013` (hex)

#### Scenario: Labels are independent
- **WHEN** the three values are derived from one phrase
- **THEN** all three differ, and changing one byte of the entropy changes all three

#### Scenario: Label drift is caught
- **WHEN** any label, the salt, or the output length in the code differs from the values above
- **THEN** the fixed test vector test fails

### Requirement: Entry encryption envelope
Entries SHALL be encrypted with AES-256-GCM using `enc_key`, a fresh random 96-bit nonce per encryption, and a 128-bit tag. The stored bytes (`entries.ciphertext`) SHALL be the envelope `v (1 byte, value 0x01) ‖ nonce (12 bytes) ‖ ciphertext ‖ tag (16 bytes)`. The plaintext SHALL be the UTF-8 JSON of the entry content with `"v":1`. The client SHALL validate the decrypted shape (`v`, `amt` positive integer, `type` of `in` or `out`, `cat` string, `note` string of at most 200 characters, `ts` ISO string, optional `sub {id, period}`) and treat a non-matching result as unreadable data. The server SHALL check only the size limit.

#### Scenario: Fixed envelope vector
- **WHEN** `enc_key` is the vector above, the nonce is `000102030405060708090a0b`, the AAD is the vector in the AAD requirement, and the plaintext is the UTF-8 bytes of `{"v":1,"amt":15000,"type":"out","cat":"makan","note":"tes","ts":"2026-12-20T05:00:00.000Z"}`
- **THEN** the envelope is 120 bytes and equals the hex `01000102030405060708090a0b5bcd49dedee0f7f617189cdc8ceb3b41d14ed251a98aafd889036fde3bdb026b861f1f89ce579a124c191bfecc925eca7222269cd5991a363a25bb7268d9ea294f6017d9ea4ac6faea9fde74d375be3d55642e61d0618f540ab8e146e377621fd5a04869d8d17ddce6160c`

#### Scenario: Round trip
- **WHEN** an entry is encrypted and then decrypted with the same key, user id, entry id, and key version
- **THEN** the original content is returned

#### Scenario: Flipped bit is rejected
- **WHEN** any single bit of the envelope (including the version byte, nonce, ciphertext, and tag) is flipped
- **THEN** decryption fails and no content is returned

#### Scenario: Nonce is not reused
- **WHEN** the same content is encrypted twice with the same key and AAD
- **THEN** the two envelopes differ in the nonce and in the ciphertext

#### Scenario: Wrong shape after decryption
- **WHEN** a correctly authenticated plaintext has `amt` equal to `1.5` or `-3`, or a `note` of 201 characters
- **THEN** the client reports the entry as unreadable instead of using it

### Requirement: Unambiguous AAD
The additional authenticated data SHALL be fixed-width binary so that concatenation cannot be ambiguous. For an entry: the 16 ASCII bytes `kas/aad/entry/v1` ‖ `user_id` as 16 raw UUID bytes ‖ `entry_id` as 16 raw UUID bytes ‖ `key_version` as a 4-byte big-endian unsigned integer ‖ `v` as 1 byte (53 bytes in total). For the vault: the 16 ASCII bytes `kas/aad/vault/v1` ‖ `user_id` (16 bytes) ‖ `key_version` (4 bytes, big-endian) ‖ `v` (1 byte) (37 bytes in total). `user_id` SHALL come from the server session response, never typed by the user.

#### Scenario: Fixed AAD vectors
- **WHEN** `user_id` is `00000000-0000-4000-8000-000000000001`, `entry_id` is `00000000-0000-4000-8000-000000000002`, `key_version` is 1, and `v` is 1
- **THEN** the entry AAD is `6b61732f6161642f656e7472792f763100000000000040008000000000000001000000000000400080000000000000020000000101` (hex)
- **AND** the vault AAD is `6b61732f6161642f7661756c742f7631000000000000400080000000000000010000000101` (hex)

#### Scenario: Moved ciphertext is rejected
- **WHEN** a valid envelope for entry A is stored under entry id B, or under another user id, or with another key version
- **THEN** decryption fails

#### Scenario: Entry and vault are separated
- **WHEN** a vault envelope is presented as an entry envelope with the same user id
- **THEN** decryption fails

### Requirement: Vault encryption envelope
The vault SHALL use the same envelope layout (`0x01 ‖ nonce ‖ ciphertext ‖ tag`) with the vault AAD. The plaintext SHALL be UTF-8 JSON with `"v":1`. Every write SHALL use a new random nonce. The client SHALL treat an unreadable or wrongly shaped vault as an error and SHALL NOT overwrite it silently.

#### Scenario: Vault round trip
- **WHEN** a vault is encrypted and decrypted with the same key, user id, and key version
- **THEN** the original content is returned

#### Scenario: Unreadable vault is not overwritten
- **WHEN** the downloaded vault fails to decrypt
- **THEN** the client shows an error and makes no write to `/api/vault`

### Requirement: Key storage on the device
After sign-up or sign-in the client SHALL import `enc_key` as a non-extractable AES-GCM `CryptoKey`, store only that `CryptoKey` object in IndexedDB, and overwrite the raw key bytes in memory. Sign-out and sign-out-everywhere SHALL delete it from IndexedDB.

#### Scenario: Key cannot be exported
- **WHEN** code calls `crypto.subtle.exportKey` on the stored key
- **THEN** the call rejects

#### Scenario: Sign-out removes the key
- **WHEN** the user signs out
- **THEN** IndexedDB holds no key for that account and the next screen asks for the phrase

#### Scenario: Reload keeps the session usable
- **WHEN** the user reloads the page while signed in
- **THEN** entries can still be decrypted without asking for the phrase again
