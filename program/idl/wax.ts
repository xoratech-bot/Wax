/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/wax.json`.
 */
export type Wax = {
  "address": "Hqz7VhfujcK97uDEcspPab7TDUXMYLmsv68PLwkRTauu",
  "metadata": {
    "name": "wax",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Wax: automatic price-drop refunds in USDC"
  },
  "instructions": [
    {
      "name": "claim",
      "docs": [
        "Pays the price difference for two attestations that show a lower price at least",
        "the policy's gap apart. Only the agent or the policy's user can call it, so a",
        "third party can't settle a policy on a worse pair than the one the user is owed.",
        "The program can't see what the price did between the two attestations: the agent",
        "closes stale attestations when a price recovers (docs/INTERFACES.md section 4)."
      ],
      "discriminator": [
        62,
        198,
        214,
        193,
        213,
        159,
        108,
        210
      ],
      "accounts": [
        {
          "name": "claimer",
          "docs": [
            "The pool agent or the policy's user."
          ],
          "signer": true
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "policy",
          "writable": true
        },
        {
          "name": "attestationA",
          "docs": [
            "The earlier attestation."
          ]
        },
        {
          "name": "attestationB",
          "docs": [
            "The later attestation, at least the policy's gap after `attestation_a`."
          ]
        },
        {
          "name": "userToken",
          "docs": [
            "The policy user's USDC account. Create the ATA before calling claim."
          ],
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "closeAttestation",
      "docs": [
        "Agent closes an attestation and gets the rent back: either one no active policy",
        "needs any more, or a stale one after the price went back up."
      ],
      "discriminator": [
        249,
        84,
        133,
        23,
        48,
        175,
        252,
        221
      ],
      "accounts": [
        {
          "name": "pool",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "agent",
          "writable": true,
          "signer": true
        },
        {
          "name": "attestation",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "contribute",
      "docs": [
        "Adds USDC to the pool without minting shares (e.g. affiliate commissions).",
        "This raises the value of existing LP shares. With no shares there's no one to",
        "raise it for, and the next depositor's 1:1 shares would take it, so it's refused."
      ],
      "discriminator": [
        82,
        33,
        68,
        131,
        32,
        0,
        205,
        95
      ],
      "accounts": [
        {
          "name": "contributor",
          "signer": true
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "contributorToken",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "createPolicy",
      "docs": [
        "Creates a policy. The agent signs, using the price it observed at purchase time.",
        "`user` only receives the payout and doesn't sign.",
        "Prices are integer USD cents; one cent equals 10,000 micro-USDC."
      ],
      "discriminator": [
        27,
        81,
        33,
        27,
        196,
        103,
        246,
        53
      ],
      "accounts": [
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "agent",
          "signer": true
        },
        {
          "name": "payer",
          "docs": [
            "Pays rent for the policy account. Normally the agent itself."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  108,
                  105,
                  99,
                  121
                ]
              },
              {
                "kind": "arg",
                "path": "orderRefHash"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "user",
          "type": "pubkey"
        },
        {
          "name": "productHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "orderRefHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "purchasePrice",
          "type": "u64"
        }
      ]
    },
    {
      "name": "deposit",
      "docs": [
        "LP deposit: mints shares at the current share price (1:1 for the first deposit)."
      ],
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "depositor",
          "writable": true,
          "signer": true
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              },
              {
                "kind": "account",
                "path": "depositor"
              }
            ]
          }
        },
        {
          "name": "depositorToken",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "expirePolicy",
      "docs": [
        "Closes out a policy whose window and claim grace period have passed, and",
        "releases its exposure. Permissionless."
      ],
      "discriminator": [
        149,
        24,
        43,
        100,
        240,
        50,
        39,
        124
      ],
      "accounts": [
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "policy",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "initializePool",
      "docs": [
        "One-time setup. Only the program's upgrade authority can call it."
      ],
      "discriminator": [
        95,
        180,
        10,
        172,
        84,
        174,
        232,
        40
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              }
            ]
          }
        },
        {
          "name": "program",
          "docs": [
            "This program, to find its ProgramData account."
          ],
          "address": "Hqz7VhfujcK97uDEcspPab7TDUXMYLmsv68PLwkRTauu"
        },
        {
          "name": "programData",
          "docs": [
            "Proves `admin` is the upgrade authority, so nobody can front-run the setup."
          ]
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "poolParams"
            }
          }
        }
      ]
    },
    {
      "name": "submitAttestation",
      "docs": [
        "Stores an agent-signed price observation on-chain."
      ],
      "discriminator": [
        238,
        220,
        255,
        105,
        183,
        211,
        40,
        83
      ],
      "accounts": [
        {
          "name": "pool",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "agent",
          "writable": true,
          "signer": true
        },
        {
          "name": "attestation",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  116,
                  116,
                  101,
                  115,
                  116,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "arg",
                "path": "productHash"
              },
              {
                "kind": "arg",
                "path": "observedTs"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "productHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "price",
          "type": "u64"
        },
        {
          "name": "observedTs",
          "type": "i64"
        }
      ]
    },
    {
      "name": "updatePool",
      "docs": [
        "Admin updates the config (agent key, cap, windows, exposure ratio).",
        "Existing policies keep the cap, expiry and attestation gap they were created with."
      ],
      "discriminator": [
        239,
        214,
        170,
        78,
        36,
        35,
        30,
        34
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "poolParams"
            }
          }
        }
      ]
    },
    {
      "name": "withdraw",
      "docs": [
        "LP withdrawal: burns shares for their USDC value, if the exposure limit still holds."
      ],
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "ownerToken",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "shares",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "lpPosition",
      "discriminator": [
        105,
        241,
        37,
        200,
        224,
        2,
        252,
        90
      ]
    },
    {
      "name": "policy",
      "discriminator": [
        222,
        135,
        7,
        163,
        235,
        177,
        33,
        68
      ]
    },
    {
      "name": "pool",
      "discriminator": [
        241,
        154,
        109,
        4,
        17,
        177,
        109,
        188
      ]
    },
    {
      "name": "priceAttestation",
      "discriminator": [
        14,
        221,
        251,
        189,
        238,
        210,
        139,
        75
      ]
    }
  ],
  "events": [
    {
      "name": "attestationSubmitted",
      "discriminator": [
        177,
        213,
        117,
        225,
        166,
        11,
        54,
        218
      ]
    },
    {
      "name": "claimPaid",
      "discriminator": [
        212,
        155,
        88,
        118,
        128,
        99,
        132,
        42
      ]
    },
    {
      "name": "policyCreated",
      "discriminator": [
        59,
        189,
        65,
        121,
        86,
        157,
        108,
        10
      ]
    },
    {
      "name": "policyExpired",
      "discriminator": [
        165,
        34,
        27,
        82,
        79,
        188,
        9,
        244
      ]
    },
    {
      "name": "poolFunded",
      "discriminator": [
        164,
        221,
        242,
        68,
        164,
        64,
        24,
        214
      ]
    },
    {
      "name": "poolWithdrawn",
      "discriminator": [
        23,
        62,
        221,
        23,
        53,
        222,
        69,
        207
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "invalidParams",
      "msg": "Invalid pool parameters"
    },
    {
      "code": 6001,
      "name": "notUpgradeAuthority",
      "msg": "Only the program's upgrade authority can initialize the pool"
    },
    {
      "code": 6002,
      "name": "badMintDecimals",
      "msg": "The USDC mint must have 6 decimals"
    },
    {
      "code": 6003,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6004,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6005,
      "name": "insufficientShares",
      "msg": "Not enough shares"
    },
    {
      "code": 6006,
      "name": "zeroShares",
      "msg": "Deposit too small to mint any shares"
    },
    {
      "code": 6007,
      "name": "poolDepleted",
      "msg": "Pool has shares but no reserves; deposits are closed"
    },
    {
      "code": 6008,
      "name": "exposureLimit",
      "msg": "Pool exposure limit would be exceeded"
    },
    {
      "code": 6009,
      "name": "unauthorizedAgent",
      "msg": "Signer is not the pool agent"
    },
    {
      "code": 6010,
      "name": "unauthorizedClaimer",
      "msg": "Only the agent or the policy's user can claim"
    },
    {
      "code": 6011,
      "name": "badObservedTs",
      "msg": "Attestation timestamp is too old or in the future"
    },
    {
      "code": 6012,
      "name": "policyNotActive",
      "msg": "Policy is not active"
    },
    {
      "code": 6013,
      "name": "policyNotExpired",
      "msg": "Policy can't be expired yet"
    },
    {
      "code": 6014,
      "name": "attestationMismatch",
      "msg": "Attestation does not match the policy's product or agent"
    },
    {
      "code": 6015,
      "name": "attestationOutsideWindow",
      "msg": "Attestation is outside the policy window"
    },
    {
      "code": 6016,
      "name": "attestationGapTooShort",
      "msg": "Attestations are not far enough apart"
    },
    {
      "code": 6017,
      "name": "noPriceDrop",
      "msg": "Price did not drop below the purchase price"
    },
    {
      "code": 6018,
      "name": "unauthorizedAdmin",
      "msg": "Signer is not the pool admin"
    },
    {
      "code": 6019,
      "name": "noShares",
      "msg": "Pool has no LP shares; contributions are closed"
    },
    {
      "code": 6020,
      "name": "depositTooSmall",
      "msg": "First deposit is below the minimum"
    },
    {
      "code": 6021,
      "name": "poolNotEmpty",
      "msg": "Pool has reserves but no shares"
    }
  ],
  "types": [
    {
      "name": "attestationSubmitted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "attestation",
            "type": "pubkey"
          },
          {
            "name": "productHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "price",
            "type": "u64"
          },
          {
            "name": "observedTs",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "claimPaid",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "attestationA",
            "type": "pubkey"
          },
          {
            "name": "attestationB",
            "type": "pubkey"
          },
          {
            "name": "attestedPrice",
            "type": "u64"
          },
          {
            "name": "payoutUsdc",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lpPosition",
      "docs": [
        "A liquidity provider's share of the pool."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "policy",
      "docs": [
        "One protected purchase."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "docs": [
              "Wallet that gets paid. Not a signer: the agent creates the policy."
            ],
            "type": "pubkey"
          },
          {
            "name": "productHash",
            "docs": [
              "sha256(normalized product URL)."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "orderRefHash",
            "docs": [
              "sha256(store + \":\" + order_id)."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "purchasePrice",
            "docs": [
              "USD cents, as observed by the agent at purchase time."
            ],
            "type": "u64"
          },
          {
            "name": "capCents",
            "docs": [
              "Maximum payout, in USD cents."
            ],
            "type": "u64"
          },
          {
            "name": "premium",
            "docs": [
              "Always 0 for now (no premiums)."
            ],
            "type": "u64"
          },
          {
            "name": "startTs",
            "type": "i64"
          },
          {
            "name": "expiryTs",
            "type": "i64"
          },
          {
            "name": "minAttestationGapSecs",
            "docs": [
              "The 24h rule for this policy, copied from the pool at creation."
            ],
            "type": "i64"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "policyStatus"
              }
            }
          },
          {
            "name": "payoutUsdc",
            "docs": [
              "Micro-USDC paid out (0 until paid)."
            ],
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "policyCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "productHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "orderRefHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "purchasePrice",
            "type": "u64"
          },
          {
            "name": "capCents",
            "type": "u64"
          },
          {
            "name": "startTs",
            "type": "i64"
          },
          {
            "name": "expiryTs",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "policyExpired",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "policy",
            "type": "pubkey"
          },
          {
            "name": "user",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "policyStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "paid"
          },
          {
            "name": "expired"
          }
        ]
      }
    },
    {
      "name": "pool",
      "docs": [
        "The single price-protection pool: config plus accounting."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "docs": [
              "Only key allowed to co-sign policies and submit price attestations."
            ],
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "capCents",
            "docs": [
              "Maximum payout for a policy, in USD cents."
            ],
            "type": "u64"
          },
          {
            "name": "proportionalCapEnabled",
            "docs": [
              "When enabled, each policy cap is min(cap_cents, 3% of its purchase price)."
            ],
            "type": "bool"
          },
          {
            "name": "policyDurationSecs",
            "type": "i64"
          },
          {
            "name": "minAttestationGapSecs",
            "docs": [
              "Minimum time between the two attestations a claim needs (the 24h rule)."
            ],
            "type": "i64"
          },
          {
            "name": "claimGraceSecs",
            "docs": [
              "How long after expiry a policy can still be claimed before anyone may expire it."
            ],
            "type": "i64"
          },
          {
            "name": "maxExposureRatioBps",
            "docs": [
              "outstanding_exposure must stay <= reserves * max_exposure_ratio_bps / 10_000."
            ],
            "type": "u16"
          },
          {
            "name": "totalShares",
            "type": "u64"
          },
          {
            "name": "reserves",
            "docs": [
              "Micro-USDC owned by the pool, tracked here rather than read from the vault."
            ],
            "type": "u64"
          },
          {
            "name": "outstandingExposure",
            "docs": [
              "Sum of caps of active policies, micro-USDC."
            ],
            "type": "u64"
          },
          {
            "name": "totalPaid",
            "type": "u64"
          },
          {
            "name": "policyCount",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "vaultBump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "poolFunded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "from",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "docs": [
              "0 for contributions."
            ],
            "type": "u64"
          },
          {
            "name": "reserves",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "poolParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "capCents",
            "type": "u64"
          },
          {
            "name": "proportionalCapEnabled",
            "type": "bool"
          },
          {
            "name": "policyDurationSecs",
            "type": "i64"
          },
          {
            "name": "minAttestationGapSecs",
            "type": "i64"
          },
          {
            "name": "claimGraceSecs",
            "type": "i64"
          },
          {
            "name": "maxExposureRatioBps",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "poolWithdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "to",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "reserves",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "priceAttestation",
      "docs": [
        "A price observation signed by the agent."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "productHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "price",
            "docs": [
              "USD cents."
            ],
            "type": "u64"
          },
          {
            "name": "observedTs",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    }
  ]
};
