#!/usr/bin/env python3
"""
Basic usage examples for Hermes Protocol Python models.
"""

from hermes_protocol import (
    ExecutionRequest,
    ExecutionPlan,
    ProductStrategy,
    BusinessRequirements,
    ResearchOutput,
    LegalComplianceReport,
    EvaluationReport,
    OrchestrationOutput,
    ProjectAar,
    # Enums
    DomainContext,
    RiskLevel,
    LegalStatus,
    ExecutionStatus,
    StageGateVerdict,
    OutputFormat,
    SourceTier,
    AgentId,
)

def create_execution_request():
    """Create a sample execution request."""
    request = ExecutionRequest(
        project_id="SAV_DEP_2026_01",
        user_prompt="Create a savings deposit product with competitive interest rates for retail banking segment",
        domain_context=DomainContext.RETAIL_BANKING,
        output_requirements={
            "target_artifacts": [
                "STRATEGY",
                "BRD", 
                "PRESENTATION",
                "LEGAL_REPORT"
            ],
            "quality_threshold": 85
        }
    )
    return request

def create_product_strategy():
    """Create a sample product strategy."""
    from hermes_protocol import (
        ProductStrategy,
        ProductConcept,
        TariffStructure,
        FinancialModel,
        RegulatoryGuardrails,
        PskLimitCheck,
        MplLimitCheck,
        CbrMgsCompliance,
        PrioritizationRice,
    )

    strategy = ProductStrategy(
        task_id="PM_2026_01",
        project_id="SAV_DEP_2026_01",
        product_concept=ProductConcept(
            value_proposition="High-yield savings account with tiered interest rates and no monthly fees",
            target_segments=["Retail banking - mass affluent"],
            tariff_structure=TariffStructure(
                base_rate_percent=3.5,
                welcome_rate_percent=5.0,
                mgs_percent=4.5,
            ),
        ),
        financial_model=FinancialModel(
            funding_volume_rub=20000000000,
            welcome_rate_share_percent=35.0,
            placement_rate_percent=12.0,
            opex_percent=1.5,
            projected_nii=500000000,
            projected_nim_percent=2.5,
            cof_cost_of_funds_percent=8.0,
            ltv_cac_ratio=3.2,
        ),
        regulatory_guardrails=RegulatoryGuardrails(
            psk_limit_check=PskLimitCheck.PASSED,
            mpl_limit_check=MplLimitCheck.PASSED,
            cbr_mgs_compliance=CbrMgsCompliance.PASSED,
        ),
        prioritization_rice=PrioritizationRice(
            reach=50000,
            impact=4,
            confidence_percent=85,
            effort=3,
            score=56666.67
        )
    )
    return strategy

def demonstrate_enums():
    """Demonstrate enum usage."""
    print("=== Enum Examples ===")
    
    # Domain contexts
    for ctx in DomainContext:
        print(f"DomainContext.{ctx.name} = {ctx.value}")
    
    print()
    
    # Risk levels
    for risk in RiskLevel:
        print(f"RiskLevel.{risk.name} = {risk.value}")
    
    print()
    
    # Legal status
    print(f"LegalStatus.APPROVED = {LegalStatus.APPROVED.value}")
    print(f"LegalStatus.REJECTED = {LegalStatus.REJECTED.value}")

def demonstrate_validation():
    """Show validation in action."""
    from pydantic import ValidationError
    
    print("\n=== Validation Examples ===")
    
    # Valid request
    try:
        request = create_execution_request()
        print("✅ Valid execution request created")
        print(f"Project ID: {request.project_id}")
        print(f"Domain: {request.domain_context.value}")
    except ValidationError as e:
        print(f"❌ Validation failed: {e}")
    
    # Invalid request (missing required field)
    try:
        bad_request = ExecutionRequest(
            project_id="TEST_001",
            user_prompt="Test",
            # Missing domain_context and output_requirements
        )
    except ValidationError as e:
        print("\n❌ Expected validation error for missing fields:")
        for error in e.errors():
            print(f"  - {error['loc']}: {error['msg']}")

def demonstrate_serialization():
    """Show serialization/deserialization."""
    import json
    
    print("\n=== Serialization Examples ===")
    
    request = create_execution_request()
    
    # To JSON string
    json_str = request.model_dump_json(indent=2)
    print("JSON output:")
    print(json_str[:500] + "..." if len(json_str) > 500 else json_str)
    
    # To dict (JSON-serializable)
    data = request.model_dump(mode='json')
    print(f"\nDict keys: {list(data.keys())}")
    
    # From JSON
    parsed = ExecutionRequest.model_validate_json(json_str)
    print(f"\n✅ Round-trip successful: {parsed.project_id}")

def main():
    print("Hermes Protocol Python Models - Basic Usage Examples")
    print("=" * 55)
    
    demonstrate_enums()
    demonstrate_validation()
    demonstrate_serialization()
    
    # Create and show product strategy
    print("\n=== Product Strategy Example ===")
    strategy = create_product_strategy()
    print(f"Product: {strategy.product_concept.value_proposition}")
    print(f"NIM: {strategy.financial_model.projected_nim_percent}%")
    print(f"NII: {strategy.financial_model.projected_nii:,.0f} RUB")
    print(f"RICE Score: {strategy.prioritization_rice.score:,.2f}")
    
    print("\n✅ All examples completed successfully!")

if __name__ == "__main__":
    main()
