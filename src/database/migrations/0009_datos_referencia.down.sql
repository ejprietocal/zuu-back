-- =============================================================================
-- Zu Agro · Reversión de la migración 0009 · Datos de referencia
-- =============================================================================
-- Borra por id los departamentos, municipios y categorías que inserta la 0009. Si alguna fila está en uso (un usuario,
-- una tienda, un producto, un pedido… que la referencie), la llave foránea detiene la reversión y la transacción del
-- migrador deja la base intacta: así nunca se pierden datos reales. En una base con demostración, la reversión encadenada
-- llega aquí después de la 0100.down, que ya vació estas tablas, y no hay nada que borrar.
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

DELETE FROM public.categorias WHERE id IN (
  'f74660f4-fd66-5279-9b1a-6724ec054afb', '8853b3db-5c31-5e43-83f5-5ef851ebf70d', '2203062d-040a-5ecf-943d-d3a32b75acfe', 'b82e193e-2553-5452-beb6-ed5c9922e25d',
  'f3050061-1176-5b5a-b9cd-7a2f8ce48e7a', '420d0f15-9766-56af-88d3-62f0ded198e8', 'db6922ea-9455-51d0-b84f-736b0746621d'
);

DELETE FROM public.municipios WHERE id IN (
  '869a65af-1b8c-529b-a6cd-d47b73efd805', 'de8f8dcd-be59-59a6-962e-69c3004a791b', 'de3464a6-5e44-5d2e-8769-bdae0d0c12f3', 'a07296c9-4004-53f4-a267-1fcd3ab4b1be',
  'cf57d476-b363-5872-a3a3-7f1f2204f5a5', '463d9fc1-f19c-5eb8-9c9e-d7ce484e6635', '264d07de-9ee0-51cc-bf5c-55c94157f58b', '21da7ff8-bf3f-5949-a2db-0e48b198ba2b',
  '0d33959f-dc55-5343-a11e-f59cd741c167', '5ff92005-13d9-5eda-a97c-22b49d6d0791', 'c06470f3-88df-5209-8e00-042e7e4aa9b3', 'db1b54bb-ca1e-50c3-b89d-453c66263249',
  'cbf5066b-dda3-55bb-87fb-cadd572f1358', '1f45bc0d-b0de-5234-a65b-418cc4ebb7a7', 'c6ed41d1-cf55-5bab-bdea-dc80fccfb95b', '04becf68-efc4-5784-9767-5d34a7047aaf',
  '4cdd285d-b857-5dec-8bb0-28c551767444', 'ba37dc09-684b-531a-b17a-de788d6ca087', 'd0546589-00ec-52ae-9faf-b13b405efadd', 'f1e17150-3ac9-5dbc-bdfb-5a7702774eb4',
  '92c6ff23-29d7-5a7c-a815-d5f5fd6c611f', 'e89d9bd8-d15d-557d-939b-624a22194556', '5db320e8-1477-5fa7-aae2-88411befda25', '74b8edf8-c764-52d1-8337-db4d56a95ce0',
  '1f836465-b3db-5c9c-81a5-140eda47fc6f', '12b950fc-c07b-59de-80f5-74a4a9ac1f70', '983cdd6a-9f91-5f0c-8e74-41cf8a290659', 'cc86753b-18a8-57a8-ae0f-2ebac2aa1b9d',
  '392220e8-f69d-5a0a-8bc1-458a9f9450dd', '13b96bbb-cc5f-5ad4-a696-d9b0d8fe6d0f', 'f43df7e5-2223-52fd-a6c3-fe166c90f269', '5ccdcfbd-4db2-5917-b04a-05fbab6e7b8f',
  'bae47526-a8de-5709-ab7d-23d4b3aacfef', '27396484-19cb-54c1-814a-d6e67c83cc8a', '54112d56-7eeb-5a10-9fce-d6c6abcf9569', '652b1374-602d-5f88-810b-52feb7805f86',
  'a0319ef6-5937-5a46-b4d8-99dec77e3672', 'c475769e-d1f6-5388-91f0-13d2e7e1dd8e', '1d4100a0-6e82-57f6-b1e1-d66a56122c27', 'fb85ea42-ddfc-5ad6-a6d8-354a95fd50be',
  '1fc79c27-d193-5847-ad40-e6094f8705f6', 'fc7f6ea5-7373-5823-b65e-b16d1b44328e', '95e21a56-7ee5-545a-99a0-d355ba244912', 'e88604b5-d853-5e8e-adbf-9bf3d3f6ad85',
  '29f04b3b-49af-51a1-aa03-d0daa2615e4a', 'b9706408-9088-580a-b34f-d4097335e10a', '374ba484-e3a0-58c6-ae78-1e09e6e96d2f', 'a4f142cf-ace6-57dd-af0d-e1b2973e397e',
  '52bb22eb-cbea-57d9-b81f-8aacf6ec1557', '3ad7a058-56aa-590e-bfaa-5747348fec95', '52642b88-8c9f-559e-875d-bdee6104a6df', 'e9f3f212-a3a4-547d-a8a0-161d585724ef',
  'bd827ed9-1158-5d2c-ab7d-16090991b97a', 'abb5da6e-79b2-5cec-9db6-ed697d1affd2', 'ea528e47-b89b-5fd0-94c1-857001ac7898', '8726ec11-66ca-5ae9-834f-43785e1108b0',
  'e2e12e34-1132-5615-9ac9-7bbdd5d32804', '69651db7-d57e-506b-9557-8ac8a25feffb', '642bac3c-a700-5c07-9c9b-68c8a61dc33d', 'fcaf4938-1ba0-55de-8d02-1d578975f76c',
  '0d1887b5-6b7f-5546-8571-28723cb41466', '6db2f43c-3cc2-57ec-9b2b-27c2851ca901', 'c8e4fc74-5fd8-5dac-9bef-c9b26012b2ae', 'd864baa6-271a-5e1f-b567-3ee6a7eb7fac',
  '0af7dc75-5720-53ec-a38a-fc1a55b7c737', '3e6fad1a-1cc1-59fc-9e50-f0a3cdf2a120', '750d40eb-6868-5def-9517-cb04e9acf842', 'e3f84694-1b27-5615-9cec-4e8ecb9dcc9e',
  'f1f7c795-8030-5aaa-8aaf-0c5a39030303', 'ca3d0185-688e-59c9-bc39-7ea0932b1b2f', 'b491ce6c-1f20-58a4-ba43-82452ee08fc7', '22cd9cb2-907b-52d5-bed6-bce327155b02',
  'bd6617c4-a5f2-53dc-a5a4-c39e47a3b549', '3df0f9fd-b9ad-5b52-acb8-afaa77771727', '36e2eeb7-b385-5ced-9020-7e8871bb6387', '83a2ba98-0d71-5b46-9017-650166f5f95b',
  'ec7259bc-d177-55cc-afff-8cc2b7290265', '56965de5-083c-535d-9d18-5c3efd99c4d3', '1b514dc7-848b-5203-9b90-9c4b1698af36', '169ef161-b80c-59fd-87ce-f7fa0534b6ee',
  'c822bc29-c693-561f-bce7-adff5af7452a', '42d7e752-a3ed-5cd2-a17b-70439a71cf4f', 'd60623b6-5aa4-5860-9d9c-df3f0ef05cf1', '7b126c28-742f-5b5a-8687-cfa55722a4c8',
  'f20ac702-224b-5417-bc56-259bd92cadaf', '5f7d3ae8-bbd2-560f-936e-74ea6a08b0fb', '1a48fe9b-1e88-5c2f-9f2d-400d3cb67fb3', '94d9dc24-b42d-50bf-9c6c-d59c986394fc',
  '57c85b9e-f870-5c42-ac03-2a152f4b6b68', '2509d63a-f762-56e7-94a5-6b4ce4d2038a', 'd637866f-15fa-517a-89ba-7417b32efd1d', '48902406-2cfb-5b5e-8a79-c886e2235121',
  'b79cd9fd-0b7f-5e2c-ba55-5b07fc541473', '269a72af-9734-5478-a4e7-de7f030769a9', 'e66bf746-8af6-5668-8329-f2e3c51d32ff', 'dd09362e-5bb1-5097-8973-8fa3bda655ea',
  '3c15d1b7-b75b-52a4-977e-f07507283071', 'ac71f57b-24b8-530c-9d1d-4c49e4786752', '99adcdb3-08b8-5531-bd68-6cac9ba2fcd5', '10d6ab80-f6f1-519a-8662-0e32305686ca',
  'a67104df-4d65-5760-af4b-16b5b6d65d92', 'ecfd9b78-a4b4-54e3-84d1-fb47e151bcb5', 'a8abaea3-2159-5507-84a4-7e0447c4abb4', '4d4764ed-a298-562e-8d01-5d3bc0d1fd27',
  'ea1a4ed6-3428-566d-b93f-489189074f35', '52ee0209-d35a-5659-a53f-081c0ec86547', 'cec4855b-9fc1-5b0a-80d7-32c25844a354', '9cfef65f-e157-559c-bca1-e828757d1a35',
  'f5bc3e50-db2d-52f7-bec1-cfe869289ab3', '11f0ccf7-64b1-5fc9-9fe4-10c49ba441ba', 'd39abbfc-ccb4-55db-b5de-d19c1299c4b4', 'ea14f8d8-b1ff-5670-b04a-fa6dd4ca1a0b',
  '6840986a-16ce-5b95-915e-f6a0024867dd', 'f0e9b9d6-7a52-544a-bc9f-81b2d0d68725', '01240b8f-1508-5605-bc79-4664fac15773', 'cf0a9f4d-f65b-53f7-8f80-714a16257684',
  '511e7783-0bdb-5807-a8be-0cd8c9757a08', '6c4c26e2-a112-5846-a5b3-4fc79b6b4ed9', '962d8d3f-1468-5592-bd78-2097816bf517', '332bea86-6c05-5636-997d-075ba7e9f8a2',
  '92a608ff-83ac-546c-bd26-7ed72a83d6e2', 'a865822e-1d9e-52e8-991b-92a980699f1b', '895371d5-e1a0-578f-8478-cdf5eff5d83f', '7cedc602-3789-55f8-8fbb-01bd34c105a7',
  '66321d6c-4247-5c13-ad59-c2aa7f74e21b', 'c12835c0-9d5a-5ef7-a359-42ba57749ccc', '050d7e8d-6920-5e4e-8f05-9690c5ba2838', '27924a27-c2f4-57a1-aa4d-e8040ede86bc',
  'c80d665e-fb3e-50f3-9c79-16847a9508c2', '978d8064-fd5b-5f1b-9189-58752b680d57', '9ecceb64-1a68-5a8d-9bcf-5190f27a9a66', '795f9e13-6920-55c1-998a-1c26924faaf2',
  '98a2f3f3-7cdf-5833-8130-259f13ad25e2', '2c9f2906-bd29-58ac-a94c-7efd2859252d', '834af0de-fd02-5375-bc11-653629268109', 'a27054bf-9d13-523a-b933-70e74bce5905',
  'd1138e36-15bd-5623-979f-d09fde7fca8a', '03241635-a69f-550f-a322-ba30c385bed7', '53af01e5-3080-56f4-ac6b-b45c71912c21', 'e9309261-31e3-5104-896a-d1eef7fe1b0b',
  '7a54335a-7d1c-5990-a0cf-fd555fd56a30', '2558d4ea-eac4-56c4-9142-f9ff0c0686ea', 'cfa72777-f23d-5f6a-bc01-1266b1990d2d', '713f76c4-0713-52a6-8b16-17dc4b66ebff',
  'bde2378c-6c27-5749-bb80-fa3fc057f7bd', '38170286-0091-5b77-b203-b3b88b217553', '6fb69977-2674-519f-93e9-9e16674ec88f', 'e3d8dc42-3905-5a52-a725-9eb0a67ad5fa',
  '8199c245-d8c1-5533-ad28-bbcdb71993b9', 'bee2b7bc-db7a-5268-badd-53e2edbacade', '4ad47684-a4e0-5442-9d0d-a7e7dbc6413a', 'd09ca623-fd5a-5ed9-9110-d0a556e5aab9',
  '5f8fad33-97b0-5898-b2f3-5878f6abeb69'
);

DELETE FROM public.departamentos WHERE id IN (
  '4ab273b4-ae5f-56a2-add6-544657ae311a', 'bb06d059-d15c-5f26-86bd-f70e076eff18', '0db7ec8c-0f28-5079-9bec-a71bc36f8a15', '67dbf60e-ad5e-5d13-9bdb-52570ee41fc0',
  'dc9aad9d-67c8-5139-9244-94881bb4c89b', '56c35c7b-03d2-50fe-9bf9-f2d927dcc295', '3a86aa11-000e-5acb-a469-6d1b12898d77', '848e6027-8194-5674-91ab-8388055ed2ac',
  '41317602-78a7-50f0-9104-00a5e7364728', '5bc3ffc3-5a0f-5885-8afe-83923fca13ad', '5e5be9ad-d723-5f5c-9a17-8049dfd41c4d', '9ed310c5-b0e5-5191-bbeb-f951b84463c6',
  'c02662ea-4e36-52a5-b11b-db0ed8f41a7e', 'de44f729-9739-513b-94c0-4d6f5835c48d', 'dcc96542-bcb0-59ae-8c00-eea5e1966be7', '60b1f6c5-3390-5c36-b7d6-90d2f3feb446',
  '64ac74c1-a535-5a8d-a337-1dda0a0c214e', '7724bc13-cb68-5769-940c-2cede3a5d473', '4db59191-94e1-5056-9801-c2be10a214b7', '47bf1ebd-4f9c-53e8-bfbf-8e36ff097bae',
  '22979502-1a17-5a6b-872f-c2c6edb21d82', '513f7e07-01c0-51c5-ab3a-0299c62e7541', '480ab542-b48d-5230-ab47-b18577556d3d'
);
